# ChartBuilder: tạo và sửa chart

Tài liệu sống của việc migrate ChartBuilder (Phase 4 trong [`MIGRATION.md`](MIGRATION.md)). Cập nhật cột **Trạng
thái** khi một bước xong.

## v1 hoạt động thế nào

- **Luồng mở**: `ChartBuilderComponent` mở `VisualizeSelectionModal` (chọn loại chart), rồi đến `ChartBuilderModal`,
  một modal toàn màn hình gồm:
  - `DatabaseListing`: cây field.
  - `ConfigBuilder`: các zone thả field theo từng loại chart, cùng zone Filter và Sorting.
  - `VizPanel`: preview.
  - Tab Settings (`shared/settings`).
- **State**: `ConfigBuilderStore` giữ:
  - `configsAsMap`: ConfigType → `FunctionData[]`.
  - `filterAsMap`: group id → `ConditionData[]`.
  - Loại chart đang chọn và chart option.
- **Dựng query**: `QuerySettingResolver` chuyển state trên thành query setting, mỗi loại chart một handler.
- **Lưu**: chart giữ query trong `setting`, còn state của builder nằm trong
  `extra_data = { configs, filters, current_chart_type }`. Khi mở lại, builder đọc từ `extra_data`.
- **Key**: v1 snake_case hoá mọi key khi gửi đi, nên server lưu kiểu `configs.x_axis[].function_family`,
  `legend_optional`, …

Code v1 cần đọc:

- `screens/chart-builder`
- `screens/dashboard-detail/components/data-builder-modal`
- `src/shared/resolver`
- `src/shared/module/ChartBuilderModule.ts`
- `web/docs/CREATE_CHART_FLOW.md`
- `di-core/common/services/function-builder` và `condition-builder`

## Quyết định (2026-10-27)

- **`extra_data` giữ đúng format của v1.** Mỗi field được map tường minh theo cả hai chiều, để chart tạo ở v2 mở được
  bằng builder v1 và ngược lại.
- **Query setting vẫn là raw JSON** (theo M2). Builder sinh ra đúng JSON của server.
- **Resolver của v1 thành một typed map** `chartType → { canBuild, build }` gồm các hàm thuần, không dùng DI container.
- **Vị trí code:**
  - `core/chart-builder`: logic thuần, gồm FunctionData, ConditionData, các builder function / condition / query
    setting và viz options mặc định.
  - `features/chart-builder`: UI và reducer. Sau này RLS policy và query editor cũng dùng lại.
  - Modal là một lazy chunk riêng.
- **Loại chart làm trước**: chỉ những loại v2 đã render được:
  - Column, Bar, Line, Spline, Area và các biến thể inverted (series).
  - Pie, Donut, Semi pie.
  - Number và Table (flatten).
  - 8 filter widget và 2 loại inner filter.

  Các loại còn lại hiện trong picker ở trạng thái disabled, thay vì cho tạo chart không render được. Chúng được bổ
  sung dần cùng từng loại chart (CB7).
- **Chart không có `extra_data.configs`** (tạo tay hoặc từ bản cũ) mở ra với các zone trống, giống v1. Preview vẫn
  hiện setting đang lưu, và setting chỉ bị thay khi người dùng sửa config. Không dựng ngược configs từ setting.
- **Preview** áp các control hiện tại của dashboard (`buildChartQuery`), giống v1.
- **Tạm thời chưa làm trong builder:**
  - Add Calculated Field, Add Measure và Update Table By Query trong cây field. Làm sau khi ChartBuilder xong, đã làm
    ở CB8.
  - Matching location của Map: không port, vì đây là anti-pattern của v1. Map sẽ có thiết kế riêng.
  - AI prompt (dựng chart từ mô tả bằng lời) và trợ lý (Copy to assistant, Summarize, Forecast): để cho một dự án
    riêng.

## Phát hiện ở CB0 (2026-10-27)

- **Image docker cũ hơn `web/`.** Picker của `rocket-bi-web:latest` không có Spline, Line / Area Inverted Axes và Semi
  Pie. JSON của các loại này lấy theo source `web/`: dùng chung handler series và pie, chỉ khác chart type.
- **Những điểm bất thường trong dữ liệu đã lưu, phải giữ nguyên:**
  - `num_elems_shown` là chuỗi (`"10"`), không phải số.
  - Condition `in` vẫn ghi hai giá trị đầu vào `first_value` / `second_value`.
  - `current_chart_type` của Donut viết hoa chữ D (`Donut`).
  - Bar hiển thị zone Y-Axis trước X-Axis, nhưng group by vẫn lưu trong `x_axis` như các chart series khác.
- **Inner filter** được lưu bằng cách sửa chart cha (`widgets/{id}/edit` kèm `chart_filter`, id `-(id + 10)`,
  `current_chart_type: drop_down_filter`), không có widget riêng.
- **Filter gắn chart control:**
  - Trong `extra_data`, condition giữ `control_id` và `all_values` rỗng.
  - Trong `setting`, filter thành `dynamic_condition` gồm `dynamic_widget_id`, base condition với
    `possible_values: ["0", "0"]` và `extra_data.control_types: []`.
  - Danh sách control của v1 liệt kê mọi chart trong dashboard, không chỉ filter.
- **Chart adhoc** (setting có `sql_views`) mở builder trên bảng adhoc (`databases/adhoc/tables`, v1
  `AdhocBuilderConfig`): không chọn database, không có action trên bảng. Danh sách control của dashboard bỏ chính
  chart đang sửa.
- **Chưa có trong fixture**, sẽ bổ sung khi cần:
  - Filter nhóm OR: UI v1 không cho tạo rõ ràng, cần đọc `FilterDraggable`.
  - Dynamic function: thả một chart control vào zone trục.
  - Spline, Inverted, Semi Pie: image không có, xem ý đầu tiên.

Cách tạo lại fixture: mở v1 ở `http://localhost:5050` và dùng Playwright tạo chart qua chính builder của v1. Trong mỗi
zone có link "click here", dùng để chọn field thay cho kéo thả. Sau đó lưu kết quả của `GET dashboards/3`. Nút
Add/Cancel của v1 là `div.di-button`, không phải `<button>`.

Có hai fixture:

- `builder.fixture.json`: dashboard như server lưu.
- `builderRequests.fixture.json`: body mà v1 gửi khi Add, cùng `chart_filter` của inner filter.

Test so với **fixture thứ hai**. Lý do là server chuẩn hoá lại setting trước khi lưu:

- Thêm `group_by_func` / `aggregate_func`, `result_type`, `drill_through_fields`, `is_include_null`,
  `dynamic_function_ids`.
- Đổi `num_elems_shown` thành số.
- Bỏ giá trị trùng trong `possible_values`.

## Quyết định ở CB1 (2026-10-27)

- **`FunctionData` và `ConditionData` là interface thuần, không phải entity deneric2**, có hàm `fromJson` / `toJson` map
  từng field. Lý do: deneric2 tự điền default cho key vắng mặt (`dynamic_function: {}`), mà v1 coi mọi
  `dynamic_function`, kể cả `{}`, là chart control, nên chart sẽ hỏng. Ngoài ra, giá trị bất biến cũng hợp với reducer
  hơn. Key nào vắng thì vẫn vắng khi ghi lại: round-trip `extra_data` của cả hai fixture cho ra đúng JSON ban đầu.
- **Key zone dùng đúng key đã lưu** (`x_axis`, `legend_optional`, ...), không đổi tên.
- **Condition dùng chung `conditionBody` với `core/query/internalFilter`.** Riêng danh sách condition của từng family
  theo builder của v1: family date có thêm `equal` / `not equal`.
- **Default viz options theo v1 đang chạy**, không theo source. Hai bản lệch nhau ở chart series: bản đang chạy có
  legend ở đáy và `plot_options.area.stacking`. Các type mà v1 đang chạy không có thì theo source. Options được viết ở
  dạng camelCase như code v1, rồi đổi key bằng chính `snakeCase` của v1 (`toStoredKeys` trong `core/query/vizOptions`).
- **Đổi loại chart** thì lấy default của type mới và chỉ giữ lại title cũ (v1 `mergeWith`).
- **Bug v1 không mang sang:**
  - Condition gắn chart control trên cột nested bị mất `get_array_element`. v2 giữ nó trên base condition.
  - v1 ghi giá trị hiện tại của control vào setting lúc lưu (`applyDynamicFilters`). v2 chỉ áp giá trị đó lúc query.
- **Giữ như v1:**
  - First, Last và Week of Year không dựng được function, nên item đó bị bỏ khỏi setting.
  - Number gửi `compare_request: null`.
  - Slicer trên cột date bỏ scalar function của cột.

## Quyết định ở CB2 (2026-10-27)

- **Một reducer thuần** (`features/chart-builder/state/builderState.utils.ts`) bọc trong `useBuilderState`. Context
  dùng chung cho các panel sẽ thêm ở CB4, khi đã có panel cần đến nó.
- **Kéo thả dùng chung `DropAction` của `shared/field-dnd`.** Reducer áp nó bằng `applyDrop`:
  - Field kéo từ cây vào lấy function mặc định của zone đích.
  - Item chuyển sang zone khác giữ nguyên function, nhận id mới và sorting của zone đích (Ascending trong Sorting,
    Unsorted ở zone khác), và `display_as_column` bị tắt (v1 `FunctionNodeBuilder`).
- **Id mới bằng id lớn nhất đang dùng + 1**, áp riêng cho item, condition và group. v1 lấy số ngẫu nhiên (0–5000 với
  item) nên có thể trùng, mà v1 lại tìm item theo id. Cách mới cũng giữ reducer thuần.
- **Đổi loại chart**, theo v1 `changeConfig`:
  - Quay lại type của lần sửa zone gần nhất thì lấy lại đúng zone và options lúc đó.
  - Sang type khác thì gợi ý zone từ lần sửa đó (`suggestConfigs`) và lấy default options, chỉ giữ title cũ.
  - Chưa sửa zone lần nào thì bắt đầu với zone trống.
  - Filter luôn được giữ nguyên.
- **Setting đang lưu** được giữ cho tới khi người dùng sửa zone, filter hoặc đổi type (quyết định D2). Sửa options ở
  tab Settings thì vẫn dùng setting đó, chỉ thay phần options.
- **Function convertor của Table**: một cột đổi giữa nhóm (group by, date histogram, aggregation) và không nhóm (none)
  thì các item còn lại đổi theo, trừ measure và chart control.
- **Dọn options khi xoá function chưa làm.** v1 chỉ làm việc này cho Collapse Table và Pivot Table, nên nó sẽ đi cùng
  hai type đó ở CB7.
- **Bug v1 không mang sang:**
  - `suggestConfigs` đếm sai `maxItem` khi lấy item từ nhiều zone.
  - Slicer, Date và Input không có zone Sorting và Filters, nhưng v1 vẫn áp sort và filter còn sót lại từ type trước,
    và người dùng không thấy cũng không xoá được. v2 giữ chúng trong state (để quay lại type cũ vẫn còn) nhưng không
    đưa vào setting.
  - Condition mới: v1 đặt `current_option_selected` và `current_input_type` là `in` cho mọi kiểu cột. v2 đặt theo
    condition mặc định (`in` / `equal` / `between`).

## Quyết định ở CB3 (2026-10-27)

- **Cây field** (`features/chart-builder/field-tree`) có hai tab, Database và Chart Control, như v1.
  - Tab Database có dropdown chọn database. Nút search thay dropdown bằng ô search; ô search trống mà mất focus thì
    quay lại dropdown.
  - Chart ad hoc chỉ hiện bảng của nó, có ô search, không có dropdown (v1 `AdhocBuilderConfig`).
  - Mỗi dòng là một `FieldDraggable` với payload `FieldTreePayload` (`column` hoặc `control`), dùng cho CB4.
- **Field kéo vào giữ đúng JSON của v1:**
  - Cột thường là `table_field`. Cột của bảng ad hoc là `view_field` (theo `view_name`, không có `db_name`, giống
    relationship).
  - Measure là `expression_field`, calculated column là `calculated_field`, cả hai kèm `expression`.
  - Cột trong cột nested có `field_name` là `` `nested.inner` `` và `isNested`.
  - `tableName` / `columnName` là display name, như v1.
- **Database và bảng mở sẵn:**
  - Sửa chart: mở database được chart dùng nhiều nhất, cùng các bảng của nó.
  - Thêm chart: mở database dashboard dùng nhiều nhất, cùng các bảng của nó.
  - Không tìm được thì lấy database đầu tiên và mở bảng đầu tiên.
  - Người dùng tự đổi database thì mở bảng đầu tiên.
  - Trạng thái mở/đóng được nhớ riêng cho từng database.
- **Search** tìm theo tên bảng (giữ cả bảng) hoặc tên cột (chỉ giữ cột khớp), tối đa 20 bảng, và mở hết các bảng
  tìm được.
- **Chart control:**
  - Danh sách gồm main date filter và mọi chart khác của dashboard, trừ chart đang sửa, sắp theo tên (v1).
  - Title lấy từ viz options, nếu trống thì lấy tên widget (v1 để trống).
  - Tab filter có nhiều cột là function controller: `table_columns` / `default_table_columns` mang
    `dynamic_function_id`, mặc định là các cột được chọn sẵn, nếu không có thì là cột đầu tiên.
- **Dùng chung với dashboard:**
  - `ColumnTypeIcon` và `columnKind` chuyển sang `shared/schema`.
  - Query key của schema chuyển sang `shared/schema/schemaQueries`. Drill trong dashboard cũng dùng nó.
- **`SchemaService` mở rộng:**
  - Thêm `listDatabases` (`GET databases`, sắp theo display name).
  - Đọc thêm display name, `table_type`, `query`, measure, calculated column và cột nested. Key nào server để trống
    thì bỏ qua.
- **Icon chart của v1** được copy sang `public/chart-builder/charts`, gồm cả type chưa build được, vì control và
  picker (CB5) cần dùng.
- **Chưa làm ở bước này:** action trên bảng và cột (đã làm ở CB8). Cây field chưa được gắn vào builder; việc này làm ở CB4 và
  CB5.

## Quyết định ở CB4 (2026-10-27)

- **Context của builder** (`state/BuilderContext.tsx`): `BuilderProvider` giữ state, setting và `dispatch`, cùng chart
  control của dashboard, `sqlQueryOf` và `dashboardId`. Các panel đọc nó qua `useBuilder`.
- **Kéo thả** (`features/chart-builder/dnd`): `BuilderDndProvider` bọc cây field và config panel trong một
  `FieldDndProvider`.
  - Zone id là key đã lưu (`x_axis`, `sorting`, ...). Zone Filters có id `filters`, thả vào đó thì tạo nhóm OR mới.
    Mỗi nhóm AND là một zone `filters:<groupId>` nằm trong zone Filters, và được ưu tiên vì là zone trong cùng.
  - Zone config nhận cột, item và condition đã có field. Trong các chart control, nó chỉ nhận function controller (v1
    `disabledDropConfig`).
  - Zone Filters nhận cột, item và condition, nhưng không nhận measure. Chart control kéo từ cây thì nhận nếu nó có giá
    trị để lọc (number và table không có).
  - Item chuyển giữa hai zone config thì move. Kéo vào / ra Sorting, và giữa zone config với Filters thì copy.
    Condition kéo sang nhóm khác thì move, giữ id; nhóm bị rỗng thì xoá.
  - `builderActionOf` đổi `DropAction` thành action của reducer: condition kéo vào zone config thành item mới, item
    kéo vào Filters thành condition mới.
- **Reducer bổ sung:**
  - Thả lên item của zone một item đã đầy thì thay item đó: giữ id, và giữ function nếu cột cùng loại (v1
    `mergeConfig` + `isDiffFieldType`). Measure và chart control luôn lấy function mặc định.
  - Function controller thả vào zone thành item `Dynamic`: field là `chart_control_field` như v1, `dynamic_function`
    là data của control.
  - `addCondition` nhận vị trí trong nhóm. Thêm `moveCondition`.
- **Item của zone** (v1 `DraggableItem`): function family, type và sorting (chỉ ở zone Sorting) là các link mở menu.
  Family lấy theo kiểu cột (`core/chart-builder/functionOptions`), không theo zone, như v1. Measure và chart control
  không có menu family. Menu "..." gồm Config và Remove.
- **Dialog Config** (v1 `ConfigModal`) gồm display name, function, sorting và top N. Sorting chỉ có ở zone Sorting
  hoặc với aggregation; top N chỉ có khi đã sort. Validate bằng zod như v1: display name bắt buộc, top N là số nguyên
  dương khi đang bật. Khác v1:
  - Đổi family trong dialog thì lấy type đầu tiên theo kiểu cột, giống menu nhanh. Dialog v1 luôn lấy Count all cho
    aggregation, kể cả cột số.
  - Top N lưu dạng số; v1 lưu chuỗi đã gõ. v1 đọc được cả hai.
  - Display as column: v1 không có UI cho nó, nên làm cùng Pivot Table ở CB7.
- **Trình sửa condition** (v1 `InternalFilterPopover`):
  - Một danh sách condition chung, thay cho hai chế độ Range / Selection của v1. Khi lưu `in` / `not in` trên cột số
    hoặc ngày, `filter_mode_selected` là `selection` để v1 mở lại đúng.
  - Manual Input: condition dạng danh sách lấy giá trị cột từ server như v1 `SelectionFilter` (`select_distinct`, sort
    ASC, 80 dòng mỗi trang, nút Load more). Giá trị rỗng và null không hiện, vì condition danh sách bỏ qua chúng.
    Condition khác dùng `FilterValueInput`, chuyển từ header filter sang `shared/filter-input`.
  - Chart Control: chọn control, rồi chọn giá trị của control cho condition: `selected_value`, hoặc start / end với
    date select, slicer và main date filter. Number và table không làm control được (v1 `isEnableControl`).
  - Đổi chế độ hoặc đổi control thì xoá giá trị đã chọn. v1 nhớ lại giá trị của chế độ trước.
  - Condition không nhận giá trị (`is null`, ...) không có chế độ Chart Control.
  - Condition đang theo control mà dashboard không còn control nào thì mở ở Manual Input; Apply bỏ `control_id`.
- **Thả chart control vào zone Filters** (v1 `FilterDraggable`) tạo một condition chưa có field, hiện là "Select field":
  - Menu chọn field mở ngay sau khi thả, rồi trình sửa mở ở chế độ Chart Control với control đó. Condition chưa có field
    trong chart đã lưu thì chỉ mở menu khi bấm vào.
  - Khi chưa có field, condition không vào `setting` và query, chỉ nằm trong `extra_data` với `field: {}`. v1 lưu thiếu
    hẳn key `field`, rồi chính nó không mở lại được chart đó; v2 đọc được cả hai dạng.
  - Đổi sang cột khác loại thì condition về mặc định nhưng vẫn giữ control.
- **Chưa làm ở bước này:**
  - Chọn field bằng menu bảng / cột (v1 `SelectFieldContext`): link "click here" của zone và click tên item hoặc
    condition để đổi field. Đã làm ở CB5.
  - Edit Measure trong menu của item. Đã làm ở CB8.

## Quyết định ở CB5 (2026-10-27)

- **Gắn vào dashboard qua một host component:**
  - Route `/dashboard/:name` dùng `DashboardBuilderPage` (`features/chart-builder`). Trang này truyền
    `ChartBuilderHost` cho `DashboardPage`, và host là một lazy chunk riêng. Dashboard không import ChartBuilder;
    route embedded vẫn dùng `DashboardPage` không có builder.
  - Trang dashboard giữ request đang mở (`ChartBuilderRequest`: `addChart`, `configChart`, `addInnerFilter`,
    `configInnerFilter`). `ChartBuilderBridge` chỉ còn `open(request)`.
  - Host được render bên trong `DashboardControlsProvider`, nên preview áp các control hiện tại của dashboard và các
    header filter (nếu chart bị ảnh hưởng bởi filter), giống v1.
- **Luồng:**
  - Add chart: picker trước (lưới 39 chart + 9 filter như v1). Loại chưa build được thì disabled.
  - Config chart: mở thẳng builder trên chart.
  - Add chart filter: bắt đầu bằng Dropdown, loại inner filter đầu tiên của v1.
  - Builder có ô chọn loại chart để đổi type, gồm các loại cùng nhóm (chart + filter, hoặc inner filter). v1 dùng hàng
    icon kèm "View all".
- **Lưu** (`host/builderSession.utils.ts`, JSON trong `core/chart-builder/chartWidget.ts`):
  - JSON widget giống v1 `getFinalChartInfo`: name là title, description là subtitle, `background_color` /
    `text_color` lấy từ options (key snake_case đã lưu), nếu thiếu thì dùng `#0000001A` / `#fff`. Kiểm bằng
    `builderRequests.fixture.json`: dựng lại đúng 19 body mà v1 gửi.
  - Chart sửa giữ các key của nó, kể cả `chart_filter`. `extra_data` của builder được ghi đè lên `extra_data` đã lưu.
  - Chart mới được tạo ở -1/-1 với kích thước v1 `getDefaultSize` theo setting (`chartSizeOf`). Grid sẽ tìm chỗ
    trống, như M6.
  - Inner filter được lưu bằng cách sửa chart cha, với `chart_filter.id = -(id + 10)`. "Delete chart filter" bỏ
    `chart_filter` mà không mở builder.
  - Lưu qua `useDashboardEditor` (cập nhật cả cache). Lỗi thì báo bằng message của server và giữ builder mở.
- **Nút Add / Update** bị disabled khi zone chưa dựng được setting hoặc preview lỗi (v1 `isDisableAddOrUpdate`).
- **Rời builder:** chỉ hỏi xác nhận khi đã sửa gì đó. `dirty` nghĩa là state khác state lúc mở, vì reducer trả lại đúng
  state cũ với action không đổi gì.
- **Control trong builder:** mọi chart khác của dashboard cùng main date filter. Inner filter không có control nào,
  như v1.
- **Chart ad hoc** (setting có `sql_views`): cây field chỉ hiện bảng của view, đọc bằng `databases/adhoc/tables` với
  câu SQL đã thay tham số. Không có tab Chart Control. Nếu đọc lỗi thì mở builder trên database như v1.
  - **Khác v1:** tham số lấy theo giá trị đã lưu của chart. v1 lấy giá trị hiện tại của các input.
- **Preview** dùng `ChartRenderer` / `FilterRenderer` và `useWidgetData` (thêm cờ `enabled`) của dashboard:
  - Id là id của widget đang sửa (chart mới là -1), để inner filter và selection của chính nó vẫn có tác dụng.
  - Filter widget giữ selection riêng của preview; slicer bỏ selection khi đổi giữa số và ngày.
  - Không query dưới quyền View As (host bọc `ViewAsProvider` không có user).
  - Bấm header của table để sort như trên dashboard. Sort và trang chỉ để xem, không lưu vào chart (muốn lưu thì dùng
    zone Sorting): giữ khi sửa ở tab Settings, mất khi sửa zone. Ở v1 (theo code) sort này bị lưu vào setting mà zone
    Sorting không hiện.
- **Modal render tại chỗ** (`getContainer={false}`), không qua portal, để biến CSS theme của dashboard áp được lên
  preview.
- **Chọn field bằng menu** (v1 `SelectFieldContext`, `config-panel/FieldMenuView`):
  - "click here" của mỗi zone thêm field vào cuối zone; ở zone Filters thì tạo nhóm mới.
  - Click tên item hoặc tên condition để đổi field: cùng loại cột thì giữ function / condition, khác loại thì về mặc
    định (`changeItemField`, `changeConditionField`).
  - Menu của Filters không có measure. Item là chart control thì click tên mở danh sách control để đổi, chỉ gồm các
    function controller mà zone nhận; v1 liệt kê mọi control.
  - Bảng lấy từ `useFieldTree` qua `FieldChoicesContext`.
- **Donut:** renderer của dashboard vẽ `donut_chart_setting` bằng code của pie. v1 `DonutChart` chỉ khác `PieChart`
  ở `innerSize` trong options. Trước bước này Donut đã build được nhưng hiện "not supported".
- **Tab Settings** chưa có nội dung; làm ở CB6.

## Quyết định ở CB6a (2026-10-28)

- **Sửa options như v1** (`core/chart-builder/vizChanges.ts`):
  - Mỗi thay đổi là một lodash path theo camelCase của v1 (`title.style.fontSize`, `yAxis[1].visible`,
    `plotOptions.series.response.<vizKey(name)>.name`), giống `ChartOption.setOption`.
  - `applyVizChanges` đổi options đã lưu sang camelCase, áp các path rồi đổi lại bằng `toStoredKeys`, nên v1 đọc được.
    Giá trị `undefined` thì xoá key (khi gửi đi, `undefined` của v1 cũng mất).
  - Reducer có action `vizChanges` thay cho `options`. Sửa options không đổi `touched`, nên chart chưa có builder data
    vẫn giữ setting đã lưu, chỉ thay phần options (quyết định D2).
  - Query không gửi options, nên sửa setting không query lại; preview vẽ lại ngay.
- **Code** ở `features/chart-builder/settings`:
  - `fields/`: control dùng chung (text và number áp dụng khi Enter hoặc mất focus như v1 `InputSetting`, select,
    color, toggle, align, Revert to default).
  - `tabs/`: mỗi tab một view. Giá trị mặc định và các thay đổi gồm nhiều key nằm trong `commonTabs.utils.ts` và
    `seriesTabs.utils.ts`.
  - `SettingsPanel` chọn bộ tab theo loại chart. Ở bước này chỉ chart series (Column, Bar, Line, Spline, Area và các
    biến thể inverted) có tab; các loại khác vẫn báo chưa có (CB6b, CB6c).
- **Bố cục:** các tab là panel thu gọn được theo thứ tự của v1, mở sẵn Title & Subtitle. Tab Settings chiếm chỗ của
  cây field và config panel, preview giữ nguyên kích thước. Nền của preview lấy theo `background` của options.
- **Màu là biến theme** (`var(--text-color)`, ...): ô màu hiện "Theme" với màu hiện tại; chọn màu thì lưu hex.
- **Display:** chọn từng series theo response của preview (key `vizKey`, sắp theo tên như v1), rồi đổi tên, Type (Column
  hoặc Bar, Line, Area, Lollipop), marker, dash, line width và trục. Chưa có data thì báo là series sẽ hiện khi chart có
  data.
- **Dual Y Axis:** bật thì chuyển series thứ hai sang trục phải, tắt thì đưa mọi series về trục chính và bỏ min /
  max của trục phải, như v1. Series nào dùng trục phải thì chọn ở Display.
- **Khác v1:**
  - Tooltip: v1 lưu font vào `tooltip.fontFamily`, nhưng cả tab lẫn chart đều không đọc key này. v2 lưu vào
    `tooltip.style.fontFamily`. Revert về màu của theme, không về tooltip tối `#333645`.
  - Background: v1 luôn hiện trắng (truyền nhầm prop); v2 hiện màu của chart.
  - Gridlines: v1 coi `'0'` (đã tắt) là vẫn bật; v2 đọc theo số.
  - Display: Revert bỏ `type` riêng của series thay vì ghi chart type, vì `line_inverted` không phải type của
    Highcharts. Marker, dash và line width theo type Highcharts của series, nên Spline cũng có dash. Danh sách Type của chart Spline
    bắt đầu bằng Spline; v1 không có mục này.
  - Data label condition: bật Min / Max thì lưu luôn giá trị đang hiện. v1 ghi `condition.min = 0` (số, không phải
    object), và khi bật Max lại ghi nhầm vào Min.
  - Display unit của Donut lưu dưới `plot_options.pie`, nơi renderer đọc. v1 ghi vào `series`.
  - Không ghi default lúc mở tab. Các tab trục của v1 tự revert khi trục chưa có setting (`created`).
- **Hai cờ của tab Other**, có ở những loại chart mà v1 `VisualHeaderConfigs` liệt kê: `is_enable_drilldown` hiện nút
  drilldown trên card (mục Drill down trong menu không cần cờ), `is_enable_zoom` cho menu có Change date function.
- **Data label của pie** (label format, distance) và các tab của pie, number, table: CB6b.

## Quyết định ở CB6b (2026-10-28)

- **Pie, Semi pie, Donut** (v1 `PieSetting` / `DonutSetting`): Legend, Title & Subtitle, Data Color, Data Label,
  Background, Tooltip, Other, theo thứ tự của v1 (Legend đứng đầu). Data Label có thêm Label style
  (`name_and_value`, `name_and_percent`, `name`) và Label position (`distance`, -100 đến 60, slider áp dụng khi thả
  tay), lưu dưới `plot_options.pie.data_labels`.
- **Number** (v1 `NumberSetting`): Title & Subtitle, Theme, Icon, Data Label, Tooltip, Background, Other.
  - Theme: 6 theme v1 cho chọn (`style_1` đến `style_5`, `style_area_1`), ảnh ở `public/chart-builder/kpi-themes`,
    preset ở `settings/number/kpiThemes.json`. Chọn theme thì thay nguyên từng key của theme, giữ text của title,
    subtitle, prefix, postfix, icon đang chọn và lựa chọn trend line (v1 `ThemeTab`).
  - Icon: lưới icon `setting-icon-*` của v1 theo nhóm (`kpiIcons.json`), lọc theo tên, cùng màu icon, màu nền và
    hình dạng (bo góc). Các icon vừa chọn nằm ở nhóm Recent đứng đầu, lưu trong local storage dưới key của v1
    (`recent_icons`).
  - **Khác v1:** chart chưa có icon mà tắt Show icon thì v1 lại bật icon của theme; v2 giữ đúng lựa chọn. Revert của
    Data Label không ghi `displayUnit` ở gốc options (key mà không ai đọc). Recent xếp icon mới nhất trước, tối đa 16;
    v1 xếp cũ nhất trước và không giới hạn.
  - Tab Comparison (nay là Date Range) làm ở CB7a. Tab Tooltip giữ như v1 nhưng KPI không có tooltip để áp.
- **Table** (theo lựa chọn 2026-10-28): chỉ các tab mà renderer table của v2 đọc: Title & Subtitle (có toggle bật /
  tắt như v1), Background và Other (display unit mặc định None, precision, dấu thập phân, dấu phân cách hàng nghìn).
  Style, Grid, Header, Values, Field formatting, Conditional formatting và Tooltip của v1 làm cùng renderer table vẽ
  được các style đó (CB7b1, CB7b2), cùng lúc với font, màu và căn lề của title trong table.

## Quyết định ở CB6c (2026-10-28)

- **Tab của filter** (v1 `TabFilterSetting`, `SlicerFilterSetting`, `DateFilterSetting`, `InputFilterSetting`,
  `TreeFilterSetting`): Title (chỉ title, không subtitle và căn lề, như v1 `FilterTitleTab`), tab control theo loại
  filter, Background, Other. Inner filter (Dropdown, Tab của chart) không có Title và Background.
  - Tab, Single / Multi choice, Dropdown: Position (row / column), màu active / inactive, search box và placeholder.
    Dropdown không có các mục này; inner filter không có Position. Choice dùng `choice_active_color` /
    `choice_de_active_color` như v1. Ô màu hiện màu mà renderer đang vẽ (`tabFilterColors`).
  - Slicer: Step (trừ slicer theo ngày), giá trị mặc định, so sánh From / To (`from.equal`, `to.equal`).
  - Slicer không có cột (v1 `DynamicSettingTab`), chỉ để làm control cho chart khác: Step, giá trị mặc định, "Use with
    date", rồi Min / Max hoặc khoảng ngày (`from.value`, `to.value`). Min lớn hơn Max thì đầu kia đi theo.
  - Date select, Input: chỉ giá trị mặc định.
  - Tree: màu active / inactive, giá trị mặc định.
- **Giá trị mặc định** (`settings/filter/filterDefault.utils.ts`, v1 `DefaultValueSetting`):
  - Nút "Use the preview's selection" lưu selection hiện tại của filter trong preview vào `default.setting`; Reset ghi
    `null` như v1. Tab hiện giá trị đang lưu, và nút chỉ bật khi selection khác giá trị đó.
  - Preview của filter bắt đầu từ giá trị mặc định đang lưu (`defaultControlValues`), như trên dashboard.
  - `value` có dạng mà dashboard đọc lại: danh sách giá trị (tab, dropdown, key cột với function control), cặp
    `[from, to]` (slicer), `{ mode, dates }` (date select), `{ selected_keys, expanded_keys }` (tree, giữ
    `expanded_keys` đã lưu), chuỗi (input). Test khứ hồi: giá trị ghi ra được `defaultControlValues` đọc lại đúng
    selection.
  - Filter theo giá trị (tab, dropdown) lưu thêm `conditions` là condition `in` của v1, vì dashboard v1 dùng nó để áp
    giá trị mặc định cho inner filter. Các loại khác v1 không đọc `conditions` (`isEnableFilter` luôn false), nên v2
    không ghi.
  - Chọn All (không chọn gì) thì không có giá trị mặc định (`null`).
- **Khác v1:**
  - v1 lưu màu inactive vào `de_active_color` nhưng đọc `deactivate_color`; v2 đọc và ghi `de_active_color`, key mà
    renderer đọc.
  - Revert của Tab controls giữ giá trị mặc định; v1 xoá luôn nó. Giá trị mặc định có nút Reset riêng.
  - Ô placeholder bị disable khi tắt search box (v1 viết sai tên prop nên ô này không bao giờ bị disable).
  - Slicer lưu giá trị mặc định là cặp `[from, to]`. Slicer thường của v1 lưu object range, trong khi chính dashboard
    v1 lại đọc theo cặp.
  - Slicer không có cột: chọn khoảng ngày thì ngày cuối được lưu tới hết ngày, để slicer không thiếu ngày đó. Khoảng có
    sẵn khi bật "Use with date" (đầu năm tới lúc bật, như v1) thì không. Đổi "Use with date" thì xoá giá trị mặc định đã
    lưu, vì nó thuộc loại kia; v1 giữ lại.

## Quyết định ở CB7a (2026-10-28)

Number: date range, comparison và trend line (v1 `ComparisonUtils`, `NumberWidget`, tab Comparison). Spec lấy từ v1 và
kiểm bằng backend local.

- **Lõi thuần** `core/query/comparison.ts`, đọc `data_range`, `comparison`, `trend_line` trong options đã lưu:
  - Điều kiện theo mode: `this_*` → `current_*`, `last_day/week/month/quarter/year` → `last_n_*` = 1,
    `last_7_days` / `last_30_days` → `last_n_day` 7 / 30, `custom` → `between_and_including` theo range đã lưu,
    `all_time` → không có điều kiện.
  - Comparison bật: gửi `compare_request` ở gốc body (`mode: "RawValues"`, server chỉ nhận PascalCase). Kỳ so sánh của
    mode tương đối là cùng điều kiện kèm `interval_function` (`past_n_*`); của range custom là range tính sẵn (kỳ
    trước có cùng số ngày, hoặc lùi 1 tháng / quý / năm); comparison custom dùng range riêng của nó. All time so với
    không gì cả, nên giá trị so sánh là tổng.
  - Chỉ bật date range: thêm một filter request trên cột ngày.
  - `buildChartQuery` gắn cả hai, nên dashboard, preview và export đều dùng. Response đọc
    `compare_responses.RawValues` thành `compareValue`.
- **Trend line:** một query series thứ hai (`useKpiTrend`), giá trị theo thời gian (`Trend by` → `to_*_num`), sắp
  tăng dần, trong range. Vẽ bằng spline / areaspline trơn: không trục, legend, tooltip.
  - Server OR các phần tử của `filters` (mỗi nhóm của zone Filters là một `and`; đã thử trên backend local). Vì vậy
    điều kiện range được `and` vào từng nhóm, không thêm thành phần tử riêng. Bản đầu của CB7a thêm riêng, nên chart có
    filter thì trend line bỏ qua range.
- **Cột ngày trong cột nested** (`` `nested.inner` ``, hoặc bảng tên có dấu chấm như v1 `SchemaUtils.isNested`):
  - Mọi điều kiện trên cột ngày có `scalar_function: get_array_element` (index 1): range, hai kỳ của
    `compare_request`, filter request, filter của trend line.
  - Trục và sort của trend line có `get_array_element` làm `inner_fn` của `to_*_num`, như v1 làm với item của zone
    (`DiFunctionResolver`).
  - Tab Date Range liệt kê cả cột ngày trong cột nested, nhãn `bảng.nested.cột`.
  - Backend local: server nhận shape này (scalar lạ thì lỗi 400 khi parse), nhưng MySQL không có `get_array_element`
    (500 `an implementation is missing`). Cột nested chỉ có trên ClickHouse, nên chưa chạy được trên stack local.
- **Dropdown range cho người xem** (v1 `DateRangeDropdown`): trên layout không theme, khi bật date range, nằm giữa
  header và giá trị.
  - Nhãn là range dạng `MMM D, YYYY - MMM D, YYYY` (mode tương đối tính theo hôm nay), `All Time` khi không có range.
  - Mở đúng popover của main date (`MainDateCalendarView`): 14 mode của v1 kể cả Custom và All Time, hai lịch,
    Cancel / Apply.
  - Lựa chọn chỉ nằm trong view của chart (`ChartView.dateRange`, cùng chỗ với drill / zoom / sort), không lưu, mất khi
    reload, như v1. `viewedSetting` ghi `data_range.mode` / `date_range` lên setting đang xem (`withDateRange`), nên
    giá trị, comparison, trend line và export đều đi qua `buildChartQuery` như cũ.
  - Preview của builder chỉ hiện nhãn, không mở popover: range sửa ở tab Date Range.
  - Đã kiểm trên dashboard: chọn Last Month thì `compare_request` và filter của trend line đổi sang `last_n_month`.
- **Layout của KPI** theo v1:
  - Không theme: PercentageBar dưới giá trị (icon lên / xuống, % không dấu, giá trị so sánh; xanh `#4dcf36` / đỏ
    `#ea6b6b`), trend line xanh / đỏ phía dưới.
  - `style_area_1`: icon lớn bên trái, giá trị và % trên một hàng, trend line dọc đáy card cao 126px.
  - Theme khác có trend line: trend line bên phải (70%, tối đa 296px), mờ dần sang trái.
  - Theme khác không có trend line: % dạng pill ở góc trên phải.
  - Màu của %: màu của giá trị (`color_by_inherit`), hoặc màu tăng / giảm. Màu trend line: màu riêng, hoặc màu của
    % (`color_by_percentage`).
- **Tab Date Range** (v1 Comparison tab): bật date range, cột ngày (mọi cột ngày của các bảng trong builder, như
  v1), mode, ngày custom, Compare with với kỳ so sánh, Trend line (Display as, màu, Trend by), Revert tắt cả ba. Chỉ
  hiện khi có cột ngày. Đổi mode thì lưu luôn range như v1, và range của comparison preset đi theo.
- **Khác v1:**
  - Chỉ bật date range: v1 lọc theo range đã lưu, nên "last 30 days" đứng yên ở ngày lưu chart. v2 để server tính mode
    tương đối, như v1 vẫn làm với comparison.
  - Previous period của last 7 / 30 days: v1 chỉ lùi 1 ngày; v2 lùi đúng 7 / 30 ngày.
  - Trend line giữ filter của chart và filter của dashboard; v1 bỏ hết.
  - Layout có theme: v1 hiện giá trị so sánh chưa định dạng khi `display` là value; v2 định dạng như giá trị.
  - Bật trend line không reset màu, và không ghi `comparison.trend_by` thừa.
  - Default của tab không được ghi khi mở tab (v1 merge vào props mà không emit).
  - Dropdown của người xem: v1 sửa thẳng object setting của chart (`NumberQuerySetting.setDateRange`), nên lựa chọn
    có thể lọt vào lần lưu sau và vào builder. v2 giữ nó riêng trong view.
  - Dropdown luôn nằm trên giá trị. v1 đặt nó ở góc phải, dưới PercentageBar, khi có trend line.
  - Cột nested: v1 chỉ thêm `get_array_element` cho điều kiện của range (`buildDateFilterCondition`), không cho range
    custom của comparison, filter request và trend line; tab của v1 cũng không liệt kê được cột ngày trong cột nested.
    v1 nhận ra cột nested theo tên bảng có dấu chấm, nên cột chọn từ cây field hiện tại không bao giờ được thêm.
- **Backend local:** MySQL lỗi 500 (`No database selected`) với `between_and_including` trên cột datetime
  (`MySqlParser` sinh `toDateTime(...)` của ClickHouse). Range custom và comparison custom vì vậy chưa chạy được trên
  stack local; các mode tương đối chạy được.

## Quyết định ở CB7b1 (2026-10-28)

CB7b chia thành: **CB7b1** style của table (Style, Grid, Header, Values, Tooltip) cùng renderer; **CB7b2** Field
formatting và Conditional formatting; **CB7b3** Collapse Table; **CB7b4** Pivot Table.

- **Renderer** (`features/dashboard/charts/table/tableStyle.utils.ts`, v1 `TableStyleUtils.getTableSettingStyle`):
  options thành biến CSS trên table. Màu đã lưu thường chính là biến của theme (`var(--header-background-color)`), nên
  v2 đặt tên biến riêng (`--ft-*`) thay vì đổi sang hex như v1 (`parseColor`). Đọc: font, màu, cỡ, căn lề, nền và text
  wrap của header; màu và nền của dòng chẵn / lẻ, font, cỡ, text wrap của dòng; đường grid dọc (header, body), ngang
  (body), row padding; nền card; title và subtitle (font, màu, cỡ, căn lề, trước đây chưa áp).
  - Header căn lề theo option như v1, không theo kiểu cột; ô số trong body vẫn căn phải.
  - Header và dòng total dính có màu trong suốt thì vẽ đè lên một nền đục (nền card, nền dashboard, rồi màu trang), để
    dòng cuộn bên dưới không lộ ra. v1 trộn màu (`combineColor`).
  - Kéo mép phải của header để đổi độ rộng cột, ở cả ba loại table (`useColumnWidths`, `ColumnResizer`), tối thiểu 50px.
    Độ rộng chỉ nằm trong view, không lưu vào chart; bỏ khi table có cột khác.
  - Phân trang lấy màu chữ của header như v1.
- **Tooltip của ô** (v1 `TableTooltipUtils`): mọi ô header và body có chữ hiện toàn bộ nội dung sau 1 giây, màu và
  font theo `tooltip.*`. Tooltip mở trong `.dashboard-theme`, nên màu là biến theme vẫn có tác dụng.
- **Tab Settings** theo thứ tự v1: Title, Style, Grid, Column headers, Values, Background, Tooltip, Other.
  - Style: 6 theme của v1 (bản light, `settings/table/tableThemes.json`). Chọn theme ghi tên theme và mọi setting của
    nó; Revert về Default.
  - Grid: màu, độ dày, bật ở Header / Body cho đường dọc, Body cho đường ngang.
- **Khác v1:**
  - Bỏ các toggle Total và Header của đường ngang: table phẳng không có dòng total và chỉ có một dòng header, nên
    trong v1 chúng không có tác dụng.
  - Theme không ghi các key mà không ai đọc (`total.*`, `value.is_word_wrap`, `value.style.align`,
    `value.style.color`); font `Arial` ghi thành `Arial, sans-serif` cho khớp lựa chọn.
  - Revert của Values ghi đúng biến theme. v1 ghi `var(----row-even-background-color)` (dòng thành trắng) và
    `--row-odd-background-color` (dòng trong suốt).
  - Revert của Grid và Tooltip về giá trị của table mới. v1 về grid của theme tối và màu chữ khác.
  - Danh sách theme không phụ thuộc theme sáng / tối của dashboard (v1 lấy theo base theme; với custom thì rỗng). Hai
    bản chỉ khác grid của Default.
  - Độ rộng cột đã kéo được giữ khi sang trang và khi sort; v1 mất ở mỗi lần vẽ lại.

## Quyết định ở CB7b2 (2026-10-28)

Field formatting và Conditional formatting của table phẳng; collapse table và pivot table dùng chung.

- **Phát hiện:** trên table phẳng, v1 không bao giờ vẽ Background, Font color và Icon. v1 xin server các cột phụ
  (`formatters`), nhưng `table_chart_setting` bỏ qua chúng (đã thử trên backend local). Chỉ Data bar chạy, vì nó chỉ
  cần min / max của cột (`min_max_values`, theo tên cột, tính trên toàn bộ kết quả). v2 nay đọc `min_max_values`.
- **Lựa chọn:** formatting trên giá trị của chính ô thì v2 tính ở client, từ giá trị đó và min / max của cột. Formatting
  đọc field khác, hoặc cùng field với hàm khác, thì đọc một cột ẩn của query. Cột group by chữ, ngày hoặc boolean cũng
  vậy, trên chính field của nó: color scale và rules đọc cột ẩn theo Summarization (mặc định `count`), như v1, vì giá trị
  của ô không có chỗ trên thang màu; chỉ Field value đọc thẳng ô. Table liệt kê dòng thì luôn đọc thẳng ô.
- **Cột ẩn** (`core/chart-builder/formatterColumns.ts`, v1 `buildTableColumns`), lưu trong `formatters` của setting:
  - Dựng từ options khi build setting, và khi conditional formatting đổi dù chưa sửa zone nào.
  - Tên là `__formatter_<n>__`, và v2 tìm cột theo `formatter_key`. Server so nhãn của pivot bằng `contains`, nên tên
    của v1 (chứa tên cột được tô) lẫn với cột thật.
  - Table phẳng: `toQueryRequestJson` nối chúng vào cuối `columns` với alias riêng, chỉ trong request, nên không cần sửa
    server và setting vẫn như v1. Nhờ vậy màu theo field khác, thứ v1 lưu nhưng không bao giờ vẽ, nay hiện ra. Cột ẩn mà
    query không chạy được với nó thì không gửi, ví dụ field của bảng mà chart không dùng.
  - Table có group thì đọc field qua Summarization; table chỉ liệt kê dòng thì đọc thẳng field, vì aggregate không có
    GROUP BY làm hỏng query. Collapse table không có cột group by hay aggregate cũng là table liệt kê dòng.
  - Color scale và rule phần trăm dùng min / max của field được đọc, không phải của cột được tô.
  - Renderer tách cột ẩn khỏi header (`splitFormatterHeaders`), kể cả cột do v1 lưu. File tải về không có chúng.
- **Renderer** (`charts/table/tableFormatting.utils.ts`, `columnDecorations.tsx`):
  - Formatting tìm theo `vizKey(tên cột)`, đúng key v1 ghi. v1 còn khớp theo tiền tố, nên cột "sales" lấy formatting
    của "salesAmount"; v2 chỉ khớp đúng tên.
  - Field formatting: display unit và precision riêng của cột, đè lên của table; màu, nền, căn lề cho values / header
    khi bật Apply to.
  - Color scale: trộn RGB tuyến tính giữa min, center (nếu bật) và max, với giá trị custom; ô trống theo Default
    formatting. Màu không phải hex (biến theme) thì lấy màu gần hơn.
  - Rules: rule đầu tiên khớp thắng; `>` / `>=` cần thêm `<` / `<=`; `=` so một giá trị; percent so vị trí trong
    min / max; `blank` khớp chữ và ô null (server bỏ hẳn key của ô đó), còn chuỗi rỗng tính là 0 như v1.
  - Field value: giá trị đọc được chính là màu CSS, hoặc địa chỉ ảnh với icon.
  - Data bar: thanh âm và dương hai phía trục, theo min / max (hoặc custom), trái sang phải hoặc ngược lại; trục chỉ vẽ
    khi màu không trong suốt. Icon: theo rules, bên trái, phải hoặc chỉ icon, căn trên / giữa / dưới.
- **Tab Settings** (sau Values, như v1):
  - Field formatting: chọn cột, màu chữ, nền, căn lề, Apply to header / values (bật thì lưu luôn màu và căn lề đang
    hiện, như v1), display unit, precision.
  - Conditional formatting: chọn cột; bật / tắt Background color, Font color, Data bars (chỉ cột số hoặc aggregate),
    Icons; "Advanced controls" mở dialog: Format by (color scale, rules, Field value), Based on field, Summarization,
    data bar, icon (6 style của v1 đặt sẵn rules; icon của rule chọn trong lưới 225 icon của v1). Lưu khi các số hợp lệ
    và chart đọc được field.
  - Bật một formatting chưa có thì dùng default trên field của chính cột (v1 làm vậy với cột số / aggregate). Cột khác
    thì mở dialog trước, Save mới bật. Formatting đã lưu mà chart không đọc được field của nó cũng vậy.
- **Khác v1:**
  - Based on field của table phẳng chỉ liệt kê field của các bảng mà cột của chart đang dùng. Field đã lưu mà chart
    không đọc được thì dialog báo và không cho lưu; v1 cho chọn mọi bảng.
  - Bỏ Apply to total của Field formatting và Apply to của Conditional formatting: chỉ pivot table có dòng total.
  - Revert của Field formatting xoá display unit và precision của cột để theo table; v1 ghi None và 2.
  - Bật lại Data bar giữ setting cũ; v1 reset về default.
  - Renderer kiểm `enabled`; v1 dựa vào việc formatter tắt không được gửi.
  - Icon là chữ trong React; v1 chèn emoji bằng HTML (có thể bị XSS từ setting).

## Quyết định ở CB7b3 (2026-10-28)

Collapse Table (v1 `ChartType.Table`, type `table`). Spec lấy từ v1 và kiểm bằng backend local.

- **Phát hiện:**
  - Query setting là `group_table_chart_setting`, viz options là `table_chart_setting`. Handler giống table phẳng: cột
    số / aggregate có `is_calc_min_max`, `formatters` theo conditional formatting (v1 `TableQuerySettingHandler`).
  - Zone Columns như Table, nhưng field mới mặc định group by text, Sum số, Year ngày (v1 `COLLAPSE_TABLE_CONFIGS`).
  - Viz options mặc định khác table phẳng ở hai chỗ: title `Untitled chart`, header dùng secondary font (weight 400). v1
    đang chạy gửi đúng như source.
  - Response vẫn là `json_table_response`, nhưng key của header là hash (`960db2`), không phải vị trí cột. Mọi cột
    group by chung một header (của cột đầu). Group tiếp theo nằm trong `children` của record, cấp cuối có
    `children: []`. Có từ 2 cột group by thì label cột aggregate là `<name> by <cột group đầu>`. Giá trị là chuỗi
    (`"3.433024325E7"`).
  - Server phân trang và đếm `total` theo dòng cấp trên cùng; sort áp ở mọi cấp. `min_max_values` tính ở cấp cuối,
    nên giá trị của dòng cha có thể vượt max, và color scale thường cho nó màu của max (v1 cũng vậy).
  - Không có dòng total: `isShowFooter` của v1 `DefaultTable` luôn false. Toggle Total và Header của đường ngang ở tab
    Grid vì vậy vẫn không có tác dụng (một dòng header), nên không thêm.
- **Fixture:**
  - `collapse_table` trong `builderRequests.fixture.json`: region, country, Sum total_revenue, Sum units_sold, sort
    theo region. Đây là body v1 gửi khi Add. Widget đã xoá khỏi dashboard 3 sau đó, nên `builder.fixture.json` không
    đổi.
  - `group_table_chart_setting` trong `queryResponses.fixture.json`: response thật của setting đó, giữ 2 nước mỗi
    region.
  - Builder v2 tạo cùng chart qua Playwright gửi body giống v1 (trừ id).
- **Builder:**
  - `ChartType.CollapseTable`, catalogue, handler `groupTable`, default options. Picker bật Collapse Table.
  - Function convertor của Table áp cả cho Collapse Table (v1 dùng chung `TableFunctionConvertor`).
- **Dọn options** (`core/chart-builder/optionCleanup.ts`, v1 `ChartOptionResolver`), reducer gọi trong `removeItem` và
  `updateItem`:
  - Xoá một cột khỏi Columns thì xoá `field_formatting` và `conditional_formatting` của cột đó (key `vizKey(name)`).
  - Cột chuyển giữa nhóm và không nhóm thì xoá toàn bộ conditional formatting.
  - Hiện chỉ Collapse Table có; Pivot Table thêm ở CB7b4.
- **Conditional formatting đi theo cột** (`state/formattingSync.utils.ts`), cho cả ba loại table:
  - Đổi hàm của cột: formatting trên chính field của cột, với Summarization là hàm cũ, chuyển sang hàm mới. Summarization
    chọn khác hàm của cột thì giữ.
  - Đổi field thì cột luôn lấy tên của field mới. Tên khác đi: xoá formatting của tên cũ khi không còn cột nào mang tên
    đó, và formatting còn sót dưới tên mới (do đổi tên cột trước đó) khi trước đó không cột nào mang tên này. Field mới
    cùng tên (ở bảng khác): formatting trên field cũ chuyển sang field và hàm mới nếu cùng loại field, khác loại thì xoá;
    formatting trên field khác thì giữ.
  - Hai cột cùng tên dùng chung một formatting, vì formatting lưu theo tên cột. Đổi hàm hay field của một cột thì
    formatting đứng yên khi cột kia vẫn trên field cũ (với đổi hàm: cả hàm cũ).
  - Mở một chart đã lưu thì không đổi gì.
- **Renderer** (`charts/table/CollapseTable.tsx`, `collapseTable.utils.ts`):
  - `CollapseTable` bọc `FlattenTableView` với prop `collapse`: tree rows của antd, expanded keys do `useRowExpansion`
    giữ. Dữ liệu mới (trang khác, sort, refresh) thì đóng hết, như v1 dựng lại dòng.
  - Toggle là ô vuông +/− của v1, màu theo `toggle_icon` (`--ft-toggle-bg`, `--ft-toggle-color`). Mỗi cấp thụt 12px.
    Dòng đang mở in đậm. Màu chẵn / lẻ theo thứ tự các dòng đang hiện (v1 `getExpandedRows`).
  - Header ↔ cột (`headerColumnOf`): table phẳng theo vị trí, collapse table theo tên. Tên cột là label, hoặc label
    bắt đầu bằng `<name> by `; tên dài nhất thắng. Formatting, min / max và sort đều dùng tên cột.
- **Tab Settings:**
  - Bộ tab của table, thêm "Collapsed And Expanded" sau Values (màu nền và màu icon của toggle, Revert) khi có từ 2
    cột group by (v1 `TableSetting.enableCollapseTab`).
  - Field / Conditional formatting liệt kê các cột thành header: cột group by đầu và các cột aggregate khi có nhóm,
    mọi cột khi không (v1 `TableSetting.columns`).
  - Toggle bật / tắt title, display unit mặc định None, như table phẳng.
- **Khác v1:**
  - Bấm header để sort: v1 sort theo label. Label `<name> by ...` không khớp cột nào, nên table mất luôn sort đã lưu.
    v2 sort theo tên cột.
  - Formatting khớp đúng tên cột. v1 cắt label ở chữ `by` (kể cả trong tên, như "Baby") rồi khớp theo tiền tố.
  - Chỉ dọn options khi xoá khỏi Columns và không còn cột cùng tên. v1 dọn cả khi bỏ một item của Sorting, làm mất
    formatting của cột vẫn đang hiện.
  - Thụt lề chỉ ở cột đầu; v1 thêm padding trái cho mọi ô của dòng con.
  - Footer (số dòng, trang) luôn hiện như table phẳng của v2. v1 ẩn khi đã có đủ dòng và không quá 20.
- **Menu chuột phải trên ô** (v1 `ClickDataPoint`), cho cả ba loại table, khi xem dashboard:
  - Có Drill through và các mục của menu trên card. Ô trống (`--`), header và dòng total mở menu của card.
  - Drill through mang giá trị gốc của ô trên cột của nó; ô của cột group lấy group ở cấp của dòng. Ô ngày và ô
    aggregate không mang gì, chỉ có filter trên header của dashboard. v1 không mang giá trị nào từ table.
  - Không có "Use as a filter": v1 hiện mục này ở collapse table nhưng không lọc gì, vì table không làm control được.

## Quyết định ở CB7b4 (2026-10-28)

Pivot Table (v1 `ChartType.PivotTable`, type `pivot_table`). Spec lấy từ v1 và kiểm bằng backend local.

- **Phát hiện:**
  - Query setting là `pivot_table_chart_setting` gồm `columns`, `rows`, `values`, `formatters`; viz options cùng tên
    class. Handler (v1 `PivotQuerySettingHandler`): dựng được khi có một zone bất kỳ; rows có
    `is_calc_group_total: false`, values có `is_calc_min_max: true` với mọi kiểu.
  - Zone theo v1 `PIVOT_TABLE_CONFIGS`: Columns và Rows (group by / date histogram, mặc định group by, ngày theo Year),
    Values (aggregation, Sum số, Count all chữ và ngày), không giới hạn số item.
  - Viz options mặc định là của collapse table thêm khối `total` (bật, nhãn `Total`, nền
    `var(--total-background-color)`, căn phải). v1 đang chạy gửi đúng như source.
  - v1 không có function convertor cho pivot. Dọn options (v1 `PivotTableChartOptionHandler`) chỉ khi xoá function.
  - **Response** vẫn là `json_table_response`:
    - Header đầu là row group đầu (`is_group_by`), key là hash.
    - Không có columns: các header còn lại là `<value> by <row đầu>`, row group tiếp theo nằm trong `children` như
      collapse table.
    - Có columns: mỗi giá trị của columns là một header nhóm không có key, bên dưới là một header cho mỗi value (tên
      value), hoặc chính giá trị đó khi chỉ có một value. Nhiều tầng columns thì nhiều tầng nhóm.
    - Header lá có `total` (chuỗi số), là dòng total. Record còn chứa key tổng theo dòng không có header; bỏ qua.
  - **Server lỗi 500 (`key not found`) khi có columns và từ 2 rows.** Vì vậy v1 chỉ gửi row đầu
    (`getCurrentQuery`), còn dòng mở ra thì query riêng (`loadSubRows`): filter `equal` theo giá trị của dòng và các
    dòng cha, `rows` là row tiếp theo đổi tên thành tên row đầu (để key header giữ nguyên), lấy hết dòng (`-1`).
  - Display as column: dialog Config của v1 không có, và server tự đặt `is_horizontal_view` cho zone Columns. Với pivot
    thì zone Columns chính là "display as column", nên v2 không làm (đóng ghi chú ở CB4).
- **Fixture:**
  - `pivot_table` trong `builderRequests.fixture.json`: columns sales_channel, rows region và country, values Sum
    total_revenue và Sum units_sold, sort theo region. Đây là body v1 gửi khi Add. Widget (id 53) đã xoá khỏi dashboard
    3 sau đó.
  - `pivot_table_chart_setting` trong `queryResponses.fixture.json`: response thật của setting đó (row đầu), giữ 3
    region.
  - Builder v2 tạo cùng chart qua Playwright gửi body giống v1 (trừ id).
- **Builder:** `ChartType.PivotTable`, catalogue, handler `pivot`, default options. Picker bật Pivot Table (loại disabled
  kế tiếp là Area Range). Dọn options mở rộng cho nhiều zone: pivot dọn khi xoá khỏi Rows hoặc Values, trừ khi zone còn
  lại có cột cùng tên.
- **Query** (`core/query/pivotQuery.ts`):
  - `toQueryRequestJson` chỉ gửi row đầu khi có columns, nên dashboard và preview đều đi qua.
  - File tải về có đủ rows: `exportSetting` đổi class thành `flatten_pivot_table_chart_setting` như v1. File ở dạng dài,
    mỗi dòng một tổ hợp row và column, và server đặt tên cột aggregate bằng biểu thức SQL.
  - `pivotSubRowSetting` dựng query cho dòng con. `useSubRowQuery` (chart-data) gắn filter request, tham số và View As
    của chart; `useChartWidget` và preview truyền nó qua `TablePaging.subRows`.
  - `applyTableSort` tìm cột cả trong `rows` và `values`.
- **Renderer** (`charts/table/PivotTable.tsx`, `pivotTable.utils.ts`, `usePivotRows.ts`), bọc `FlattenTableView`:
  - Header nhiều tầng là cột nhóm của antd; nhóm không có key nên được đặt key theo vị trí. Cả `thead` dính khi cuộn.
  - Dòng: không có columns thì lồng sẵn như collapse table; có columns thì dòng (trừ row cuối) có toggle, mở ra thì
    query dòng con bằng `useQueries` (cache theo path). `useRowExpansion` nay giữ path của mỗi dòng mở.
  - Dòng total (antd `summary`, dính đáy): khi có rows, `total.enabled` khác false và có cột có total. Nhãn dưới header
    row, total dưới cột của nó, định dạng như cột; dài hơn cột thì cắt bằng "…" và hiện đủ trong tooltip, trừ khi cột bật
    text wrap. Conditional formatting có Apply to gồm totals thì tô cả ô total (màu và icon, không có data bar) theo giá
    trị của total, đè lên màu của Field formatting; ô nhãn thì không.
  - Formatting theo tên cột: header row → row đầu; có columns với một value → value đó; có columns → tên value; không có
    columns → `<value> by ...`. Min / max theo tên value.
  - Sort: không có columns thì mọi header (row và value, theo tên cột như collapse table); có columns thì chỉ header row.
  - Cột rộng theo nội dung, cuộn ngang (`scroll.x`), vì pivot có thể nhiều cột. Không có rows thì không phân trang.
  - Cột đầu (row group) được ghim khi cuộn ngang, chữ luôn căn trái (v1 `pinned`). Không ghim khi pivot không có rows
    hoặc chỉ có một cột; table phẳng và collapse table không bao giờ ghim, như v1. Cột ghim rộng tối đa một nửa card và
    không quá 300px, để nhãn dài không che các giá trị; kéo một cột thì bỏ giới hạn này.
  - Style thêm: đường ngang giữa các tầng header, đường dọc / ngang của dòng total, màu / font / cỡ / nền của total.
    Dòng cuối của body giữ đường kẻ khi có dòng total (v1 `hide-footer`).
- **Tab Settings** (v1 `PivotSetting`): bộ tab của table, thêm Total (bật / tắt, nhãn, font, màu, cỡ, căn lề, nền,
  Revert) sau Collapsed And Expanded. Collapsed And Expanded hiện khi có từ 2 rows. Grid có thêm Header (ngang) và
  Total (dọc, ngang). Field formatting liệt kê row đầu và các value, có thêm Apply to total; Conditional formatting như
  vậy khi không có columns, chỉ các value khi có columns, có thêm Apply to (values, values và totals, chỉ totals).
- **Khác v1:**
  - Dòng con: v1 thêm điều kiện thành một nhóm OR mới trong `filters` (server OR các nhóm), nên chart có filter lấy cả
    dòng của cha khác. v2 `and` điều kiện với filter của chart.
  - Sort theo value khi không có columns (v1 sort theo label `<value> by ...`, không khớp cột nào). Có columns thì header
    value không sort được (v1 hiện như sort được nhưng không có tác dụng).
  - Căn lề của total áp cho các ô total; nhãn luôn bên trái. Ở v1 cột đầu bị ghim (`text-align: left !important`) nên
    thực tế cũng vậy.
  - Không hiện dòng total khi không cột nào có total (ví dụ không có values); v1 hiện dòng chỉ có nhãn.
  - Style ghi `total.*` của theme chỉ cho pivot, và không ghi `total.enabled` (style không bật / tắt total). v1 ghi cho
    mọi table.
  - Total rỗng (server ghi chữ `"null"`) hiện và được tô như ô trống: `--`, rule `blank`, Default formatting của color
    scale; v1 có thể tính nó là 0. Cột mà server không gửi total thì ô để trống và không tô.
    Total thường vượt max của các ô, nên color scale hay cho nó màu của max, như v1.
  - Footer (số dòng, trang) luôn hiện khi có rows, như table phẳng.
- **Chưa làm:** loại chart Flatten Pivot Table (v1 ẩn khỏi picker).

## Quyết định ở CB7c (2026-10-28)

Stacked Column (`stack_column`), Stacked Bar (`stack_bar`), Circular Bar (`circular_bar`), Lollipop (`lollipop`). Spec
lấy từ v1 và kiểm bằng backend local.

- **Phát hiện:**
  - Ba loại stacked dùng chung handler (v1 `StackingSeriesQuerySettingHandler`): vẫn là `series_chart_setting` như chart
    series, thêm `breakdown` (zone `breakdown_optional`, tối đa 1, group by / date histogram). Dựng được khi có X và Y
    như series. Lollipop dùng đúng handler series.
  - Zone (v1 `STACKING_SERIES_CONFIGS`): zone của series cùng Breakdown. Stacked Bar và Circular Bar hiện Y-Axis trước
    X-Axis như Bar (`BAR_STACKING_SERIES_CONFIGS`), key giữ nguyên.
  - Viz options: `stacking_series_chart_setting` (stacked column / bar), `circular_bar_chart_setting` (column trên pane
    polar, `inverted`, `pane.end_angle: 270`), cả hai có `stacking: normal`, marker bật, chỉ một trục Y, không có
    `plot_options.area`. Lollipop là `highcharts_series_chart_setting` với `chart.type: lollipop`; v1 đang chạy bật
    marker cho lollipop (source thì không). Default theo v1 đang chạy.
  - **Response** vẫn là `series_one_response`. Có Legend thì mỗi series có `stack` là giá trị legend của nó. Có thêm
    Breakdown thì series tên `<legend>.<breakdown>` (`Offline.C`), `stack` là giá trị legend. Không có Legend thì không
    có `stack`.
  - Renderer v1 (`StackingSeriesChart`): stack của series là nhóm chọn ở tab Stack (`stacking_group`, key `vizKey`),
    nếu không thì `stack` của server, nếu không thì `unGroup`. Vì vậy chỉ có Legend thì các giá trị legend đứng cạnh
    nhau (mỗi giá trị một stack); nhiều giá trị Y không có Legend thì chồng lên nhau; có Breakdown thì breakdown chồng
    trong cột của từng giá trị legend. Đã xem trên v1.
- **Fixture:** `stack_column` (region, Sum total_revenue, legend sales_channel, breakdown order_priority), `stack_bar`
  (item_type, Sum total_revenue và Sum total_cost), `circular_bar` (region, Sum total_revenue, legend sales_channel),
  `lollipop` (region, Sum total_profit) trong `builderRequests.fixture.json`: body v1 gửi khi Add. `queryResponses`
  thêm `stacked_series_chart_setting`: response thật của stacked column có breakdown, giữ 4 series và 3 region. Các
  widget (54–57) đã xoá khỏi dashboard 3. Builder v2 tạo cùng 4 chart qua Playwright gửi body giống hệt v1 (trừ id),
  các widget đó (58–61) cũng đã xoá.
- **Builder:** 4 type mới trong catalogue, handler `stacked`, default options. Picker bật cả 4 (loại disabled đầu tiên
  vẫn là Area Range).
- **Renderer** (`charts/series/stackedChartOptions.ts`): `ChartRenderer` vẽ hai viz class mới bằng chart series
  (`buildSeriesChartOptions`), rồi thay series (stack như v1, type theo `typesByLabel` nếu có) và tooltip chung cho cả
  category. Circular Bar đọc `chart.polar`, `pane` từ options. Lollipop đi qua renderer series như cũ.
  `HighchartsChart` nạp `highcharts-more` (polar), `dumbbell` và `lollipop`.
- **Tab Settings:**
  - Lollipop dùng bộ tab series (Display có marker, không dash).
  - Stacked (v1 `StackSeriesSetting`, `CircularBarSetting`): Title, Display (chỉ tên series, v1 `LegendNameTab`), Stack
    (khi có từ 2 series: Value / Percentage ở `plot_options.series.stacking`, ô nhóm stack cho từng series), Legend, trục
    X, trục Y, Data Color, Data Label, Background, Tooltip, Other. Stacked Bar đổi tên tab trục như Bar. Circular Bar có
    gridline trục X, không có min / max trục Y (v1). Drilldown và zoom cho Stacked Column / Bar (v1
    `VisualHeaderConfigs`).
- **Khác v1:**
  - Xoá trống ô nhóm stack thì series về stack của server. v1 lưu chuỗi rỗng, nên mọi series xoá trống bị chồng chung.
  - Tooltip có tên category ở đầu; v1 chỉ liệt kê series.
  - Data label của stacked có điều kiện min / max như chart series (v1 không truyền chart type cho tab nên ẩn, dù
    renderer có đọc). Lọc theo điều kiện dùng `isInsideCondition` như CB6a, không theo logic lỗi của v1.
  - Revert trục X của Circular Bar giữ gridline mặc định (0.5); v1 tắt.
- **Chưa làm:** Stacked Line (v1 ẩn khỏi picker), dual axis cho stacked (v1 không có tab).

## Quyết định ở CB8 (2026-10-28)

Action trên cây field: measure, calculated field, Update Table By Query, và Edit Measure trong menu "..."
của item. Spec lấy từ v1 (`DatabaseListing`, `CalculatedFieldModal`, `UpdateTableByQueryModal`, `DatabaseSchemaStore`,
`SchemaRepository`) và kiểm bằng backend local, trên view tạm `sample_v2.cb8_tmp_view` / `cb8_tmp_drop` (đã xoá).

- **Endpoint** (`core/schema/SchemaEditService`, key snake_case như server):
  - Kiểm formula: `POST databases/{db}/tables/{tbl}/expression` (calculated) hoặc `.../aggregate_expression`
    (measure), body `{ expression }`. Server chạy thử expression và trả **text thuần** là `class_name` (`int64`,
    `double`, ...); sai thì 500 kèm message của database.
  - Tạo / sửa: `POST` / `PUT .../calc_column` hoặc `.../expr_column`, body `{ column }` với `class_name` (kiểu vừa
    kiểm), `name`, `display_name`, `description`, `is_nullable: true`,
    `default_expression: { default_type: "MATERIALIZED", expr }`. Trả về bảng. `PUT` thay cột cùng `name`.
  - Xoá: `DELETE .../calc_column/{name}` hoặc `.../expr_column/{name}`, trả `true`.
  - Update Table By Query: `POST databases/{db}/tables/from_query` với
    `{ tbl_name, display_name, query, table_type, is_override: true }`. Delete table (`dropTable`, builder không dùng):
    `DELETE databases/{db}/tables/{tbl}`.
    v1 gửi thêm `adminSecretKey` và header `DI-SERVICE-KEY`; server không cần.
  - Loại data source: `GET connection` → `class_name` (`ConnectionService.getSourceType`, đọc cả loại v2 chưa setup
    được).
- **Phát hiện ở backend:**
  - Ghi đè view (`from_query`) là xoá rồi tạo lại bảng, nên **mất hết measure và calculated column**. v1 mất im lặng.
  - Server chỉ chặn trùng tên giữa các expression, không chặn trùng với cột thường (tạo được calculated `Region` trên
    bảng có cột `Region`).
  - Response của `from_query` và `GET .../tables/{tbl}` ghi `display_name` bằng `name`.
  - Delete table drop **bảng thật** trong database nếu có (DDL của connector), rồi xoá metadata. View tạo từ query
    (như hai bảng tạm ở trên) chỉ có metadata, nên không đụng tới database.
- **Formula** (`field-actions/formula.utils.ts`, v1 `ExpressionParser`):
  - Calculated field viết cột bằng `[Display Name]`, lưu bằng tên cột. Measure viết và lưu bằng tên cột như v1.
  - Đổi expression thành formula trong một lượt, bỏ qua chuỗi trong nháy và tên đứng trước `(`; khớp đúng tên trước,
    rồi không phân biệt hoa thường.
  - Tên cột mới lấy từ display name (`snakeCase` như v1, bỏ dấu, chỉ giữ ký tự ASCII vì route của server chỉ nhận
    `\w+`). Form (zod) chặn tên rỗng và tên đã có trong bảng, kể cả cột thường. Sửa cột thì giữ `name`.
- **Gợi ý hàm theo data source:** danh sách hàm của v1 (`*Syntax.ts`, 6 connector) chuyển thành
  `field-actions/catalogues/<source>.json`, mỗi file một chunk riêng, tải khi dialog mở. Không đọc được connection thì
  dùng ClickHouse như v1. Calculated field bỏ nhóm Keyword(s). Danh sách bên phải: chọn nhóm (All đứng đầu), click
  hàm hoặc đặt con trỏ lên tên hàm trong editor để xem mô tả và ví dụ.
- **Editor Monaco** (`field-actions/editor`): `monaco-editor` 0.57 + `@monaco-editor/react` (`loader.config` dùng bản
  trong bundle, không CDN), chỉ nạp `editor.api` và các contrib cần (suggest, snippet, hover, bracket, ...), cùng
  editor worker. Tất cả nằm trong chunk lazy `CodeEditor` (~3,3 MB, gzip ~850 KB; core của Monaco 0.57 đã ~2,5 MB),
  chunk của builder không chứa Monaco. Một tokenizer Monarch chung cho mọi connector: tô hàm, cột, `[...]`, chuỗi,
  số, comment. Gợi ý: hàm, rồi cột (`[Display Name]` cho calculated, tên cột cho measure); Update Table By Query gợi
  ý thêm bảng `db.table` và cột của database.
- **Dialog Update Table By Query** (`useUpdateTableQueryForm`): cây database bên trái, editor và bảng kết quả bên phải.
  Bấm bảng thì chèn `db.table`, bấm cột thì chèn tên cột, tại con trỏ. Query của view tự chạy một lần khi mở, rồi chạy
  lại bằng Execute hoặc Ctrl/Cmd+Enter (phần đang chọn, không chọn thì tất cả).
- **Sau mỗi action** (`useTableRefresh`): tải lại database bằng query `schemaKeys.database(db)` (cây field và mọi nơi
  đọc schema cập nhật), mở bảng vừa sửa, rồi đồng bộ builder với bảng mới (`state/tableSync.utils.ts`, action
  `syncTable`):
  - Item và condition dùng cột không còn trong bảng (measure / calculated bị xoá, cột mất sau Update Table By Query,
    bảng bị xoá) bị bỏ khỏi builder, nhóm filter rỗng cũng bỏ; báo số field đã bỏ.
  - Conditional formatting dựa trên một cột như vậy thì bị tắt, vì cột ẩn của nó làm hỏng query của cả chart; field được
    giữ để dialog nêu tên, và cũng tính vào số field đã bỏ.
  - Item dùng cột còn lại nhận `field_type`, `expression` và display name mới; tên item đổi theo nếu người dùng chưa
    đổi tên. Builder thành `touched`, nên setting dựng lại với formula mới khi lưu.
  - Chart đã lưu khác trên dashboard dùng cột đó không bị sửa (như v1).
- **Không có Delete Table trong builder**, giống v1 (chọn 2026-10-28): builder của v1 dùng `DatabaseListingAs.Normal`,
  chế độ không có mục này. Xoá bảng thuộc màn Data Management; `SchemaEditService.dropTable` giữ lại cho màn đó.
- **Khác v1:**
  - Sửa calculated field cũng cập nhật item đang dùng nó; v1 chỉ làm với measure, item calculated giữ expression cũ.
  - Update Table By Query tạo lại các measure và calculated column của view (kiểm lại kiểu); cái nào không chạy được
    với query mới thì báo tên. Gửi `display_name` của bảng; v1 gửi `name`. Lỗi của server hiện dưới editor (v1 chỉ báo
    "Can not update table with this query"). Không có ô nhập tham số: view có tham số chạy thử không kèm giá trị.
  - Menu của bảng mở bằng nút "..." (hiện khi hover) hoặc chuột phải; menu của measure / calculated field cũng có cả
    hai. v1 chỉ có chuột phải cho cột. Nhãn: "Edit / Delete Calculated Field" thay "Edit / Delete Column".
  - Lỗi của calculated field hiện message của database; v1 chỉ báo "Formula invalid". Câu confirm xoá cột nêu display
    name; v1 nêu `name`.
  - Chặn tên trùng với mọi cột của bảng ở client (server không chặn với cột thường).
  - Bỏ ô textarea ẩn cho tài khoản test của v1.
- **Chưa làm:** gợi ý theo ngữ cảnh của v1 trong query (`DiCompletionItemProvider`: gõ `db.` thì chỉ gợi ý bảng của
  db đó), action trên cột thường và cột nested (v1 cũng không có), quyền: menu hiện cho mọi người, server từ chối nếu
  thiếu quyền `database:edit` và message hiện ra.

## Quyết định ở CB7e1 (2026-11-04)

Funnel, Pyramid, Variable Pie và Parliament (họ pie, chọn làm trước trong CB7e ngày 2026-11-04).

- **Builder** (v1 `FUNNEL_CONFIGS`, `PYRAMID_CONFIGS`, `VARIWIDE_CONFIGS`, `PARLIAMENT_CONFIGS`):
  - Funnel và Pyramid có zone như pie (Legend, Value). Query setting `funnel_chart_setting` / `pyramid_chart_setting`,
    cùng `legend` / `value` như pie.
  - Parliament: Legend và Value, Value mặc định Count distinct với mọi kiểu cột. Query setting
    `parliament_chart_setting`.
  - Variable Pie: Legend, Value và Weight (tuỳ chọn). Query setting là `generic_chart_setting` với `columns` theo thứ
    tự legend, value, weight (khi có), như v1 `VariablepieQuerySettingHandler`.
  - `ChartType` giữ cách v1 viết: `funnel`, `pyramid`, `variablepie`, `Parliament` (viết hoa).
  - Viz options mặc định lấy theo source v1, đã so với bundle v1 đang chạy trên docker (giống nhau). Funnel không có
    `theme_color`; các key hình dạng (`neck_width`, `center`, ...) nằm ở gốc options như v1, renderer không đọc.
  - Kích thước mặc định khi thêm chart: `DefaultSize` như v1 (các setting này không override `getDefaultSize`).
- **Response:** Funnel, Pyramid, Parliament trả `series_two_response`. Variable Pie trả `generic_chart_response`
  (`headers`, `records` là mảng giá trị theo cột), parse thành kind `generic`. Đã kiểm trên backend local; fixture ở
  `queryResponses.fixture.json` (`generic_chart_setting`).
- **Renderer** (`features/dashboard/charts`):
  - `funnel/funnelChartOptions.ts`: Funnel và Pyramid với hình dạng v1 cố định trong chart. Tooltip của funnel đứng
    đầu là tên series, của pyramid là tên điểm, như v1.
  - `pie/variablePieChartOptions.ts`: mỗi record là một lát, weight thành `z`. Tooltip ghi value và weight theo tên
    cột.
  - `parliament/parliamentChartOptions.ts`: Highcharts item series, layout Parliament / Rectangle / Circle theo
    `display_type`. Giá trị vượt `max_data_point` (mặc định 1000, không có thì 1500) thì không vẽ mà báo lỗi như v1.
  - `pie/pointText.ts`: data label và tooltip dùng chung cho họ pie (pie dùng luôn). Tên điểm được escape, vì
    Highcharts vẽ bằng HTML; v1 chèn nguyên văn.
  - `HighchartsChart` nạp thêm module `funnel`, `variable-pie`, `item-series`.
  - Drill down và zoom dùng sẵn bảng `legend` của `funnel_chart_setting`, `pyramid_chart_setting`,
    `parliament_chart_setting`. Không có cross filter (v1 chỉ cho Pie).
- **Tab Settings:**
  - Funnel, Pyramid (v1 `FunnelSetting`, `PyramidSetting`): Title & Subtitle, Legend, Data Color, Data Label,
    Background, Tooltip, Other. Variable Pie (v1 `VariablepieSetting`): cùng các tab, Legend đứng đầu như pie.
  - Data Label: Funnel và Pyramid có Label style và Label position (Inside / Outside, lưu `inside` dạng boolean như
    v1), dưới `plot_options.funnel` / `plot_options.pyramid`. Variable Pie không có Label style, như v1.
  - Parliament (v1 `ParliamentSetting`): Title & Subtitle, Layout, General (Max data point), Legend, Data Color,
    Background, Tooltip, Other. Không có Data Label (v1 comment tab này). Other chỉ có Decimal point và các toggle:
    v1 ẩn display unit, precision và thousand separator.
  - Other: drilldown cho Pyramid và Parliament, zoom cho Funnel, theo v1 `VisualHeaderConfigs`.
- **Khác v1:**
  - Variable Pie: tab Data Label và display unit ghi dưới `plot_options.series`, nhưng chart v1 đọc dưới `pie`, nên
    không có tác dụng. v2 đọc đúng chỗ đã ghi.
  - Parliament: tab General của v1 ghi `num_data_point`, chart lại đọc `max_data_point`. v2 ghi `max_data_point`.
  - Parliament: v1 cố định `center` và `size` (`230%` cho Parliament, `140%` cho Circle), nên các chấm đè lên title và
    tràn ra hai bên card. v2 để Highcharts tự vừa với vùng vẽ, chỉ giữ góc bắt đầu và kết thúc.
  - Revert của Data Label trên funnel / pyramid ghi `inside: false`; v1 ghi `position`, key không ai đọc.
- **Tooltip theo theme** (sửa cho mọi chart Highcharts): tooltip `outside` nằm trong container Highcharts gắn vào
  `<body>`, ngoài `.dashboard-theme`, nên `var(--tooltip-background-color)` và `var(--text-color)` không có giá trị,
  nền và chữ thành đen. `shared/charts/tooltipTheme.ts` (gọi trong `HighchartsChart`): mỗi lần tooltip hiện, các biến
  mà options và HTML của nó dùng được gán lên container, lấy giá trị từ chart. Chart không lưu màu tooltip (như pie do
  v1 tạo) thì nền mặc định là `var(--tooltip-background-color)` (`BASE_CONFIG`). Chữ của họ pie mặc định là
  `var(--text-color)` như series; v1 dùng trắng, nên không đọc được trên tooltip sáng của theme.
- **Nợ backend:** với `generic_chart_setting`, server đưa cột `count_all` lên trước các aggregate khác, bất kể vị trí,
  nên giá trị nằm dưới header sai (ví dụ value Sum và weight Count all thì value nhận số đếm). Sum, Average, Max giữ
  đúng thứ tự. v1 cũng bị.
- **Đã kiểm trên app thật** (Playwright, backend local): dashboard tạm có cả 4 loại vẽ đúng, Parliament vượt giới hạn
  hiện thông báo, builder mở từng chart với preview và tab Settings, đổi Layout sang Circle thì preview vẽ lại.

## Quyết định ở CB7g (2026-11-17)

Drilldown Column, Drilldown Bar và Drilldown Pie (v1 `ChartType.ColumnDrillDown`, `BarDrillDown`, `PieDrillDown`). Spec
là bản GitLab của v1 (`rocket-bi-web`, nhánh `dev`, commit `baf21e068`), mới hơn `../web/` ở đúng phần này: `../web/`
còn comment ba loại trong picker và default options của chúng rỗng.

- **Builder** (v1 `TREE_MAP_CONFIGS`, ba loại dùng chung):
  - Zone Legends (`legends`, không giới hạn số item, Group By / Date histogram) và Values (`value`, một item,
    Aggregation), cùng Sorting và Filters. Mỗi legend là một level nằm dưới legend đứng trước.
  - Query setting `drilldown_chart_setting` gồm `legends` (theo thứ tự) và `value`, chung cho cả ba loại (v1
    `DrilldownQuerySettingHandler`, `DrilldownPieQuerySettingHandler`). Cần cả hai zone mới build.
  - `ChartType`: `column_drilldown`, `bar_drilldown`, `pie_drilldown`. Trong picker đứng sau Donut, icon `ic_column.svg`,
    `ic_bar.svg`, `ic_pie.svg` như GitLab.
  - Viz options mặc định theo source GitLab (`DrilldownChartOption.getDefaultChartOption(chartType)`,
    `DrilldownPieChartOption.getDefaultChartOption`): class `highcharts_drilldown_chart_setting` với `chart.type` là
    `column` / `bar`, và `highcharts_drilldown_pie_chart_setting` với `pie`. `legend` chỉ có `enabled: false`, có
    `text_color`, trục X / Y như series (pie cũng lưu, không dùng). Test so từng key (`toStrictEqual`). Chưa so được
    với một bản v1 đang chạy: v1 trên docker build từ `../web/`, không có ba loại này.
  - Kích thước mặc định khi thêm chart: `DefaultSize`. Hint của ba loại đã có sẵn trong `chartHints.json`.
- **Response:** `drilldown_response` gồm `name` (tên legend đầu), `series` (`name`, `y`, `drilldown`) và `drilldown`
  (`id`, `name`, `data`). Đã kiểm trên backend local; fixture ở `queryResponses.fixture.json`
  (`drilldown_chart_setting`: 3 legend, cắt còn 4 level). Khác type của v1: `id` là chuỗi (các giá trị nối bằng dấu
  chấm, v1 khai là số), và điểm của legend cuối vẫn mang `drilldown` dù không có level nào bên dưới.
- **Renderer** (`features/dashboard/charts/drilldown`):
  - Level đang xem là state của React (`useDrilldownLevels`), không dùng module drilldown của Highcharts.
    `HighchartsChart` gọi `chart.update` ở mỗi lần render (mở menu của điểm, đổi kích thước); khi đó chart của module
    quay về level đầu trong khi vẫn tự coi là đang drill (đã thử trong jsdom). Options là hàm thuần của response và
    level (`buildDrilldownChartOptions`), nên vẽ lại bao nhiêu lần cũng như nhau.
  - Click vào điểm có level bên dưới thì xuống level đó. Đường dẫn hiện ở subtitle như drill down của dashboard
    (`withDrillPath`): các giá trị đã click, rồi tên legend đang xem; click một giá trị để quay lại trước nó. Response
    mới không còn level đang xem thì chart về level sâu nhất còn có (`validLevelSteps`).
  - Một series, mỗi điểm một màu. Tên series là tên value ở level đầu (v1 sau commit trên; pie của v1 để trống), và
    tên level của server ở các level dưới. Tooltip ghi tên series, rồi điểm và giá trị.
  - Chuột phải vào điểm mở menu như mọi chart Highcharts.
- **Tab Settings** (v1 `DrilldownSetting`): Title & Subtitle, Data Color, Data Label, Background, Tooltip, Other.
  - Data Label chỉ có On, font, màu và cỡ chữ (v1 truyền `widget-type="drilldown"`).
  - Other có display unit, precision, decimal point, thousand separator và external filter. Không có drilldown, zoom,
    cross filter: ba loại không nằm trong `VisualHeaderConfigs`.
  - Bật / tắt và màu của Data Label được ghi thêm dưới `plot_options.series.levels[0].data_labels` như v1
    (`withLevelLabels`).
- **Khác v1:**
  - `DrilldownSetting.vue` có trong GitLab nhưng không nằm trong map `components` của `ChartSettingModal`, nên v1 chưa
    mở được panel này cho ba loại. v2 dùng nó.
  - `levels[0]`: Highcharts chỉ đọc `levels` cho tree map, sunburst, sankey (v1 copy từ `TreeMapSetting`), nên key này
    không có tác dụng với column / bar / pie. v2 vẫn ghi để options giống v1, và ghi cả khi Revert (v1 bỏ sót, hai nơi
    lệch nhau).
  - Số trong tooltip, data label và trục giá trị theo display unit, precision và dấu phân cách của tab Other. v1 không
    đọc các key này (nó đọc `metric_numbers`, không tab nào ghi) và hiện số thô.
  - Data label của pie: tab ghi dưới `series`, nhưng `ChartOption.CONFIG` của v1 tắt `plot_options.pie.data_labels`, nên
    v1 không bao giờ hiện. v2 bật theo `series`, nội dung là tên và giá trị.
  - Điểm không có level bên dưới thì không click được (con trỏ thường). v1 đưa nguyên `drilldown` của server cho
    Highcharts, nên điểm ở level cuối trông như click được mà không làm gì.
  - Bỏ `threshold: null` của `DrilldownChartOption.DEFAULT_SETTING`: với nó trục giá trị không bắt đầu từ 0, hai cột
    lệch nhau 1% trông gấp nhiều lần. Cột và thanh bắt đầu từ 0 như các chart khác của v2.
  - Pie: click là drill, không kéo lát ra (`allowPointSelect`).
  - Không có hiệu ứng zoom vào cột và breadcrumb của Highcharts. Nhãn trục của điểm drill được không gạch chân và
    không click được (v1 `activeAxisLabelStyle`).
- **Sửa kèm** (`charts/drillPath.ts`): Highcharts 13 bỏ khỏi HTML của label những attribute không có trong
  `AST.allowedAttributes`, trong đó có `data-drill-index`. Vì vậy các giá trị trong đường dẫn không mang số bước, click
  vào không quay lại được; đường dẫn của drill down dashboard (M4a) dùng chung hàm này nên cũng bị. Đã thêm attribute
  vào danh sách, test vẽ thật bằng Highcharts.
- **Nợ backend:**
  - Có sort và từ 3 legend trở lên thì các level ở giữa (không phải level đầu và cuối) bị lặp điểm (cùng tên, giá trị,
    `drilldown`), số lần không đều, và thứ tự không theo sort. v2 bỏ điểm lặp theo `drilldown` (`drilldownLevelOf`),
    không sửa thứ tự. v1 vẽ cả các điểm lặp, pie vì thế sai tỉ lệ.
  - Setting không có legend thì server trả 500; builder không gửi setting như vậy.
- **Chưa làm:** drill through từ giá trị được click. Setting này không có một dimension duy nhất (`drillColumnOf`), nên
  mục Drill through trong menu chỉ mang filter của dashboard. Drill down và đổi date function của dashboard không áp
  dụng cho setting này, như v1.
- **Đã kiểm trên app thật** (Chromium headless qua Playwright, bản build, backend local): dashboard tạm có cả 3 loại vẽ
  đúng; drill 2 level rồi quay lại bằng đường dẫn; level giữ nguyên khi mở menu của điểm và khi đổi kích thước; builder
  mở chart đã lưu; picker tạo Drilldown Pie mới bằng "click here", preview drill được, bật Data Label rồi Add; widget
  lưu trên server đúng setting và options. Chưa kiểm: mở chart do v2 tạo bằng builder của v1 GitLab (không có bản chạy).

## Các bước

| Bước | Phạm vi | Trạng thái |
|---|---|---|
| CB0 | **Payload thật.** Dashboard "v2 Builder" (id 3) tạo bằng builder v1 trên backend local (điều khiển bằng Playwright), lưu thành `core/chart-builder/builder.fixture.json`. Gồm: column (Average, đổi display name, sort Descending với top 10, filter `in`, inner filter), line (date histogram, Count distinct, legend), area, bar, pie, donut, number, flatten table, 8 filter widget và một column có filter gắn chart control | Xong |
| CB1 | **`core/chart-builder`.** Entity `FunctionData`, `ConditionData`, `extra_data`. Danh mục chart (v1 `DataBuilderConstantsV35`: zone, số item tối đa, function mặc định theo kiểu field). Builder cho function (function, table column, order by, top N, dynamic function), condition và query setting. Viz options mặc định và cách merge khi đổi loại chart. Test bằng CB0: từ `extra_data` của 19 widget, dựng lại `setting` và default options phải khớp hoàn toàn (`toStrictEqual`) với body mà v1 đã gửi | Xong |
| CB2 | **Reducer của builder** (`features/chart-builder`). Khởi tạo từ widget hoặc rỗng. Đổi loại chart (`latestState` và chuyển config như v1). Thêm / sửa / xoá / đổi thứ tự config. Filter theo nhóm. Function convertor (table; scatter và bubble đi cùng type của chúng ở CB7). Setting dẫn xuất từ state. Dọn options khi xoá function để lại CB7 | Xong |
| CB3 | **Cây field** (chỉ đọc). Chọn database (`GET databases`), bảng và cột có search và icon theo kiểu, mở sẵn các bảng đang dùng, cột kéo được, các chart control của dashboard | Xong |
| CB4 | **Config panel.** Zone theo loại chart (luật của `shared/field-dnd`). Menu của item (function family và type, sorting, display name, top N, display as column). Zone Sorting. Zone Filter có nhóm AND/OR và trình sửa condition (giá trị cột lấy từ server, chế độ Manual Input hoặc Chart Control). Display as column để lại CB7 | Xong |
| CB5 | **Ghép lại.** `ChartBuilderModal` (Cancel / Add / Update, tab Builder và Settings), picker loại chart, preview (`ChartRenderer` / `FilterRenderer`). Lưu: tạo mới đặt ở -1/-1 như M6, cập nhật, cache qua `useDashboardEditor`. Hỏi xác nhận khi rời. Truyền `ChartBuilderBridge` cho route dashboard. Inner filter thêm / sửa / xoá trong menu của chart. Chọn field bằng menu bảng / cột ("click here", click tên để đổi field). So với v1 bằng screenshot Playwright | Xong |
| CB6 | **Tab Settings**, ghi vào `setting.options` qua `vizOptions`. (a) Các tab chung (Title, Background, Tooltip, Visual header, Color) và series (General, Display, Legend, trục X / Y, dual axis, Data label). (b) Pie, number, table. (c) Filter widget và giá trị mặc định của chúng | Xong. Tab style của table và tab Comparison của Number làm ở CB7a / CB7b |
| CB7 | **Các loại chart khác.** Mỗi loại gồm renderer, builder handler và settings, làm cùng các loại chart của Phase 3. Chia theo thứ tự của `MIGRATION.md` (chọn 2026-10-28): **CB7a** Number: comparison, trend line (tab Comparison), dropdown date range cho người xem, cột ngày nested, xong. **CB7b** Tab style của table (Style, Grid, Header, Values, Field formatting, Conditional formatting, Tooltip) cùng renderer, Collapse Table, Pivot Table: CB7b1 (style), CB7b2 (field và conditional formatting), CB7b3 (Collapse Table), CB7b4 (Pivot Table) xong. **CB7c** Stacked Column / Bar, Circular Bar, Lollipop, xong. **CB7d** Area Range, Column Range (CB7d1, xong 2026-11-12: generic setting gồm X-Axis, Min Value, Max Value; renderer `charts/range`; không có tab Settings như v1), Scatter, Bubble (CB7d2, xong 2026-11-12: `scatter_chart_setting` / `bubble_chart_setting`, response `series_two` giữ nguyên điểm `[x, y(, size)]`; renderer `charts/point`; query `from 0` với `size` = Maximum data point (`pagingOf`); Legend của Scatter đổi giữa None và group thì hai trục đổi theo (`convertScatterAxes`), convertor của Bubble ở v1 không bao giờ chạy nên bỏ; tab Settings: Title, General, Legend, X / Y Axis, Data Color, Background, Tooltip, Other (Scatter có zoom). Server trên MySQL trả 400 "need 3 numeric columns" khi Bubble dùng Sum / Average, là hàm mặc định cho cột số; Maximum, Count và None chạy). **CB7e** Funnel, Pyramid, Variable Pie, Parliament (CB7e1, xong), Word Cloud (CB7e2, xong 2026-11-13: `word_cloud_chart_setting` gồm Legend và Value, response `word_cloud_response`; renderer `charts/word-cloud`, màu chữ theo Data Color, v1 đặt nhầm vào `chart.colors` nên tab đó không có tác dụng; tab Settings: Title, Data Color, Background, Tooltip, Other (có drilldown). Không có cross filter, như v1. Server trên MySQL trả 400 khi Value là Sum / Average, như Bubble), Tree map, Heat map, Gauges, Bullet. **CB7f** Wind rose (CB7f1, xong 2026-11-13: dùng lại setting, zone và renderer của stacked, options `wind_rose_setting` với `chart.polar`; tab Settings như stacked nhưng không có Display, trục X / Y không có title, trục Y không có min / max, như `WindRoseSetting` của v1), Pareto, Bell curve, Histogram, Spider web, Sankey, Line stock. **CB7g** Drilldown Column / Bar / Pie (xong 2026-11-17: `drilldown_chart_setting` gồm Legends (nhiều legend, mỗi legend một level) và Values, response `drilldown_response`; renderer `charts/drilldown`, level đang xem là state của React thay cho module drilldown của Highcharts, đường dẫn quay lại ở subtitle; default options theo source GitLab; tab Settings: Title, Data Color, Data Label, Background, Tooltip, Other. Server lặp điểm ở các level giữa khi có sort và từ 3 legend, v2 bỏ điểm lặp). Map có thiết kế riêng | Đang làm: xong CB7a, CB7b, CB7c, CB7d, CB7e1, CB7e2, CB7f1, CB7g |
| CB8 | **Action trên cây field.** Calculated field và measure (Monaco formula editor, gợi ý hàm theo connector), Update Table By Query. Delete table thuộc Data Management, như v1 | Xong |

## Ghi chú về field drag and drop

Code ở `shared/field-dnd`, story trong `Shared/FieldDnd`.

- **Cách dùng:**
  - Bọc cây field và các zone trong `FieldDndProvider`.
  - Đặt `FieldDraggable` trên các lá của cây, mỗi zone config dùng một `FieldDropZone`.
  - Truyền cho provider một luật cho mỗi zone (`size`, `maxItems`, `disabled`, `accepts`).
  - Trong `onDrop`, áp `DropAction` nhận được bằng `applyDrop` hoặc tự xử lý. v1 dựng lại function node cho zone đích
    và merge config khi replace, nên phần này làm trong factory.
- **Luật theo v1:**
  - Thêm vào cuối zone, hoặc chèn vào một khe.
  - Thay item của zone chỉ nhận một item khi zone đã đầy; chỉ áp dụng khi kéo từ cây.
  - Đổi thứ tự trong zone.
  - Chuyển hoặc copy giữa các zone (`transferModeOf`): v1 copy khi kéo vào / ra khỏi zone sorting và khi kéo ra khỏi
    zone filter.
  - Nhóm OR/AND của zone filter có thể là mỗi nhóm AND một zone; zone trong cùng được ưu tiên.
- **Không có animation sắp xếp lại khi kéo**, đây là chủ ý:
  - Vạch ở khe cho thấy field sẽ rơi vào đâu, nhờ vậy vùng nhận vẫn nằm đúng chỗ đang vẽ.
  - Kéo chỉ bắt đầu sau 4px, nên click vào menu của item vẫn hoạt động.
  - Ô nhập text và phần tử có `FIELD_NO_DRAG_CLASS` không bao giờ bắt đầu kéo.
- **Ảnh kéo** (`renderOverlay`) đi theo con trỏ, với `z-index` 2000, trên modal (1000) và popup (1050) của antd.
  Default của dnd-kit là 999, nên ảnh kéo từng bị ChartBuilder che mất. Trong builder, ảnh kéo là chính dòng field
  của cây (`FieldLabelView`: icon theo kiểu cột, measure hay chart control, và tên), nổi lên bằng nền trắng và bóng;
  item và condition kéo từ zone cũng vẽ như vậy (v1 drag image).
