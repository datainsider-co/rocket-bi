# Data Warehouse: databases, schema, query editor và relationship

Tài liệu sống của việc migrate Data Warehouse (Phase 5 trong [`MIGRATION.md`](MIGRATION.md)). Cập nhật cột **Trạng
thái** khi một bước xong. Data Cook (`/data-warehouse/data-cook`) nằm chung menu nhưng là Phase 7, không thuộc tài liệu
này.

## v1 hoạt động thế nào

- **Quy mô**: `screens/data-management` khoảng 10.5k dòng, cộng phần dùng chung: `DatabaseSchemaStore`,
  `di-core/schema`, `di-core/data-relationship`, Monaco formula (`shared/fomula`, `FormulaCompletionInput`) và relationship
  editor của dashboard (`dashboard-detail/components/relationship`). Nặng nhất: `QueryComponent.ts` (1005 dòng),
  `QueryEditor.ts` (791), `ManageRLSPolicy.vue` (747), `DataSchema.ctrl.ts` (731), `FieldManagement.vue` (657),
  `DatabaseListing.vue` (566), `DatabaseTreeView.ts` (483).
- **Không bị tắt bằng feature flag** (khác Ingestion). Header v2 đã có menu Data Warehouse trỏ tới các path của v1
  (`app/layout/header/header.utils.ts`), hiện đang ra Not found.
- **Routes** (`src/router/Router.ts:159-212`):
  - `/data-management/*` → `/data-warehouse` (redirect đường cũ).
  - `/data-warehouse` → `/data-warehouse/databases` → `/data-warehouse/databases/all` | `/trash` (sidebar All Database /
    Trash, cùng component `DatabaseListing`).
  - `/data-warehouse/schema?database&table`, `/data-warehouse/query-editor?adhoc|mode|database|table|tableDisplayName|tableType|token`,
    `/data-warehouse/relationship`.
- **Layout chung** (`DataManagement.vue`): header có icon + tên (Schema, Query Analysis, Relationship) và breadcrumb.
  Ba màn Schema, Query Editor, Relationship đều là split view: cây database bên trái (`DatabaseTreeView`), nội dung bên
  phải. State của cây đi qua `Provide/Inject` (`databaseSchemas`, `findSchema`, `loadShortDatabaseInfos`,
  `reloadShortDatabaseInfos`) dựa trên store toàn cục `DatabaseSchemaModule`.
- **Quyền**: không có kiểm tra quyền nào ở client, chỉ có kiểm tra đăng nhập. Server kiểm `database:*` (permission group
  ở Admin). Riêng Query Editor khi mở analysis đã lưu thì kiểm quyền dashboard như M5a (owner, `action_permitted`).

Code v1 cần đọc: `screens/data-management` (`views/`, `components/`, `store/`), `store/modules/data-builder/DatabaseSchemaStore.ts`,
`di-core/schema` (`SchemaRepository`, `RlsRepository`, `ExpressionParser`), `di-core/data-relationship`,
`screens/dashboard-detail/components/relationship`, `shared/components/formula-completion-input`, `shared/fomula`.

### Databases (All, Trash)

- Bảng: Name (icon + `display_name`), Owner (avatar), Created Time (`MMM DD, YYYY hh:mm A`, ẩn trên mobile), Action.
  Không sort phía server: v1 tải một lần `from=0,size=1000`, sort theo `display_name` và search substring ở client.
- Click dòng → `/data-warehouse/schema?database=<name>`. Trạng thái rỗng: "Your database is empty" / "Your trash is empty".
- Action: All có Share và Delete; Trash có Recover và Delete forever.

| Action | API |
|---|---|
| List | `GET databases/my_data?from&size`, `GET databases/trash?from&size` → `{ total, data: [{ database: { name, organization_id, display_name, created_time, updated_time }, owner }] }` |
| Delete (All) | `DELETE databases/{db}`: xoá hẳn, dù code gọi là "MoveToTrash" |
| Recover | `PUT databases/{db}/restore` |
| Delete forever | `DELETE databases/{db}` |
| Move to trash | `PUT databases/{db}/remove`: v1 ghi "unsupported by backend" và không dùng, nhưng `SchemaController` có route này |
| Create database (nút + của cây) | `POST databases { name, display_name }`, `name` là snake_case bỏ dấu của display name |
| Share | `GET databases/{db}/share/list`, `POST databases/{db}/share`, `PUT …/share/update`, `DELETE …/share/revoke` (xem dưới) |

- **Share database** không dùng `share/{type}/{id}` như dashboard mà có endpoint riêng (`SchemaShareController`):
  - `share/list` → `{ owner, total_user_sharing, users_sharing: [{ id, user, permissions, created_at, … }] }`.
  - Apply gửi song song ba request: `share` `{ resource_type: "database", resource_id, user_actions: { <username>: [actions] } }`,
    `share/update` `{ …, share_id_actions: { <shareId>: [actions] } }`, `share/revoke` `{ …, usernames }`; mỗi cái trả
    `{ username: bool }`.
  - Không có Get link, không có password. Mức quyền giống dashboard (Edit, View & Download, View, Remove access), user
    thêm mới mặc định `{org}:database:view:{db}`.
- **Không có rename** database / table / column: `RenameActions`, `DiRenameModal`, `UpdateDatabaseSchema` đều là dead code.

### Cây database (dùng chung ba màn)

- Tải: `GET databases` (short info, không có bảng); mở một database thì `GET databases/{db}` (có spinner riêng từng
  database). Query Editor lúc mount lại gọi `POST databases/multi_gets { db_names }` theo lô 10 cho **mọi** database,
  để có autocomplete.
- Search debounce 300ms theo tên database hoặc tên / display name bảng; database khớp tự mở.
- Nút +: tạo database. Nút refresh.
- Theo màn:
  - Schema: menu "⋯" của bảng (Add calculated field, Add measure, Delete table), click chuột phải cột materialized
    (edit / delete).
  - Query Editor: click bảng hoặc cột chèn `` `db`.`tbl` `` vào editor tại con trỏ.
  - Relationship: kéo bảng (HTML5 drag, `type=drop_table`) vào canvas.

### Schema (`/data-warehouse/schema`)

- **Chọn**: đọc `?database&table`, không có thì lấy database đầu tiên; chọn database → view database, chọn bảng → tab
  Table Schema. Ghi lại URL bằng `router.replace`.
- **View database** (`TableManagement`): danh sách bảng, Create table, Delete table, Delete database, Share.
- **Bảng** có 5 tab: Table Schema, Table Data, Measure Schema, Calculated Field (hai tab này ẩn trên mobile), RLS. Có ô
  search cột ở ba tab schema. Bảng đang `Processing` thì poll `GET databases/{db}/tables/{tbl}` mỗi 30s.
- **Action menu**: Query table → Query Editor `?database&table`; Update schema by query (chỉ bảng `view`,
  `materialized`) → Query Editor `mode=update`; Delete table.

| Action | API |
|---|---|
| Create table | Modal tên (bắt buộc, ≤250 ký tự, không có `\/?*"<>:|`, không trùng) → mode tạo bảng với một cột string → `POST databases/{db}/tables { db_name, tbl_name, columns, primary_keys: [], order_bys: [], display_name }` |
| Edit schema | Nút Edit (ẩn với bảng `view`). Cột có sẵn sửa được nullable, type, description (≤255), default value; display name bị khoá, không xoá cột. Thêm cột mới. Có đổi type thì hỏi xác nhận. `PUT databases/{db}/tables/{tbl} { table_schema }` |
| Delete table | `DELETE databases/{db}/tables/{tbl}` (v1 gửi kèm `admin_secret_key`, v2 CB8 xoá được không cần) |
| Delete database | `DELETE databases/{db}` |
| Calculated field | Tab liệt kê `calculated_columns`; create / edit / delete qua `calc_column`, kiểm kiểu bằng `expression` |
| Measure | Tab liệt kê `expression_columns`; qua `expr_column`, kiểm kiểu bằng `aggregate_expression` |
| RLS | `POST policies/list { db_name, tbl_name }` → `{ data, total }`; `PUT policies { db_name, tbl_name, policies }` thay **toàn bộ** policy của bảng |

- **Table Data** (preview): `group_table_chart_setting` với một `Select` mỗi cột vật lý, `POST chart/query` trang 20
  dòng, sort theo header. Đi qua store của dashboard với id giả `-2`, nên **filter và main date của dashboard mở gần nhất
  bị gửi kèm** (`FilterStoreUtils.buildQueryRequest`).
- **RLS policy**: `{ policy_id, name, user_ids, user_attribute: { key, values, operator }, db_name, tbl_name, conditions }`.
  - Operator: Equal, NotEqual (một giá trị), Contain, NotContain (tags tách bằng Enter `,` `;`), IsNull, IsNotNull. Key
    snake_case hoá khi gõ.
  - Filter: View All `[{ class_name: "always_true" }]`, View Nothing `always_false`, Custom mở ChartBuilder ở chế độ
    filter (`RLSFilterBuilderConfig`), lấy `setting.filters` làm `conditions`.
  - Thêm policy `policy_id: -1`; xoá chỉ ở local; Save gửi cả danh sách; Cancel trả lại bản clone.
- **Expression**: calculated field là cột thường có `default_expression: { default_type: "MATERIALIZED", expr }`, `name =
  snakeCase(displayName)`. v1 cho gõ `[Display Name]` rồi đổi sang tên cột (`ExpressionParser`); measure giữ SQL nguyên
  văn. v2 đã làm phần này ở CB8 (`SchemaEditService`, `FormulaFieldDialog`).
- **AI description** của cột gọi thẳng OpenAI từ trình duyệt với key: không port (chatbot đã hoãn).

### Query Editor ("Query Analysis", `/data-warehouse/query-editor`)

- **Ba mode theo URL**: `?mode=update` → EditTable (sửa query của view / materialized, tự chạy); `?adhoc=<dashboardId>`
  → analysis đã lưu; không có → query mới (có `?database&table` thì điền `select * from db.tbl`, không tự chạy).
- **Analysis đã lưu là một dashboard** `directory_type: "queries"` (v2 đã link từ directory:
  `directory.utils.ts`). Widget 0 là bảng kết quả: `RawQuerySetting` + `options.raw_query`, `options.query_parameter`.
  Các widget sau là chart tạo bằng ChartBuilder trên bảng adhoc (`sql_views[0]` giữ query). Mở analysis: giống trang
  dashboard M1 + M5a (dashboard, directory, quyền, password, breadcrumb `directories/{id}/parents`).
- **Run** (nút hoặc Ctrl/Cmd+Enter): chạy cả đoạn hoặc phần đang bôi đen. Request `POST chart/query`:
  `{ query_setting: { class_name: "raw_query_setting", sql, sql_views, options: { class_name: "table_chart_setting", raw_query, query_parameter }, parameters }, from: 0, size: 20, parameters: { <name>: "'v'" } }`.
  Phân trang bằng from / size, không sort. SQL có `limit N` (regex chỉ bắt chữ thường) thì tắt phân trang và gửi
  `from=-1,size=-1`.
- **Parameters**: quét `{{ name }}` 1s sau mỗi lần gõ, tự thêm (kiểu text) / bỏ. Kiểu text, number, date, list. Server thay
  giá trị (`parameters` của request; text / date / list bọc `'…'` không escape, number để nguyên). Đổi giá trị thì chạy
  lại; menu Edit / Set Value as Default / Delete.
- **Tab chart**: nút + gọi `POST databases/adhoc/tables { query }` lấy schema rồi mở ChartBuilder; analysis đã lưu thì
  `widgets/create`, `widgets/{id}/edit`, `DELETE widgets/{id}`. Tab 0 không sửa / xoá được.
- **Save**: query mới → chọn folder → tên → `POST dashboards/create { name, parent_directory_id, directory_type: "queries", widgets, setting }`.
  Analysis → sửa widget 0, kèm **auto-save mỗi 5s** nếu text đổi. Actions → "Create Analysis" là Save As.
- **Actions khác**: Create Table (`POST databases/{db}/tables/from_query { db_name, display_name, tbl_name, query, is_override: false, table_type: view | materialized }`),
  Update Table (mode update, `is_override: true`, Ctrl+S), Download CSV / Excel (`query/csv|xlsx`), Add Chart To
  Dashboard (chọn dashboard, tạo một input filter mỗi parameter, chart với `parameter_widget_ids`, gói trong tab widget).
- **Autocomplete**: danh sách hàm theo connector (`GET connection`), bảng / cột từ toàn bộ schema đã tải; gợi ý sau `.`.
- **AI** `//@ai <prompt>` gọi chatbot: không port (chatbot đã hoãn).
- Không có rename, share, format SQL trong editor (rename và share làm ở directory).

### Relationship (`/data-warehouse/relationship`)

- Màn bọc mỏng quanh relationship editor của dashboard với `GlobalRelationshipHandler`, luôn ở chế độ sửa.
- Thêm bảng bằng cách kéo từ cây vào canvas; bảng đã có thì không thêm. Menu bảng có Remove (chỉ global), xoá bảng thì
  xoá luôn các join của nó.
- `GET` / `POST relationships/global`, cùng format với `relationships/{dashboard_id}` (v2 đã có `getGlobalRelationship`,
  `saveGlobalRelationship`). Save dựng `views` từ các bảng trên canvas. Có Discard (hỏi trước) và hỏi khi rời trang.
- `data-relationship/components/TableItem.*` là dead code (bản LeaderLine cũ).

### Anti-pattern và bug của v1 (không mang sang)

- **Databases**: `loadListTrashDatabase` lưu vào key của All (Trash luôn rỗng và đè All); Delete ở All xoá hẳn nên Trash
  gần như không bao giờ có gì; xoá database khỏi store trước khi request xong, không rollback; Recover reset cây.
- **Share database**: đóng modal reset nhầm store (`ShareModule` thay vì `ShareDatabaseModule`), thay đổi dở rò sang lần
  share sau; đổi quyền rồi bỏ user gửi cả update lẫn revoke; key của map trong response bị camelCase.
- **Cây**: `toggleTable` đọc thuộc tính của `undefined`; selector `[data-database=…]` không quote; database có 0 bảng bị
  tải lại mỗi lần (`isShortDatabaseInfo` = "không có bảng"); `float64` không có class `Column` nên cột bị rơi; tên
  database nối vào URL không encode (thay khoảng trắng bằng `+`).
- **Schema**: Save chuyển về view mode trước khi PUT nên lỗi là mất hết chỉnh sửa; cột mới khớp theo tên nên nhiều cột
  chưa đặt tên thì sửa nhầm dòng; `TableSchema.fromObject` bỏ `primary_keys` / `order_bys` nên PUT gửi rỗng; preview dính
  filter của dashboard qua id `-2`; interval poll không bao giờ được clear; RLS xoá được ở view mode, NotEqual /
  NotContain không validate; confirm xoá calculated field ghi "measure field"; `@ts-ignore` gọi method private của cây.
- **Query Editor**: key của `setting.parameters` bị snake / camel hoá (`myParam` lưu thành `my_param`, không khớp
  `{{myParam}}`); auto-save và Save luôn ghi widget 0 dù đang ở tab khác; Create Table ghi đè text editor bằng SQL đã thay
  parameter; Update Table không thay parameter còn Create thì có; giá trị parameter không escape (vỡ SQL / injection);
  `limit` viết hoa không nhận ra; Save As để lại cảnh báo "chưa lưu" giả (`fixCommentInSql` thêm `" \n"`); multi-cursor
  lấy cột của selection đầu; gợi ý bảng bị nhân đôi giữa các database; Add Chart To Dashboard ghi `parameter_widget_ids`
  vào chart của analysis.
- **Relationship**: vị trí của bảng đã xoá vẫn nằm trong `table_positions`; key vị trí `camelCase(db + tbl)` có thể trùng
  (`ab`+`c` và `a`+`bc`); thả bảng không tính pan / zoom của canvas; kéo bảng về chỗ cũ vẫn tính là thay đổi.
- **Chung**: secret cứng (`DI-SERVICE-KEY: 123`, `admin_secret_key: 12345678`), OpenAI key trong trình duyệt, store nuốt
  lỗi, `cloneDeep` / `isEqual` để dirty check.

## v2 đã có gì dùng lại được

| Cần cho | Đã có ở v2 | Việc phải làm |
|---|---|---|
| Schema đọc | `core/schema/SchemaService` (`GET databases`, `databases/{db}`, `detectTableSchema` = `databases/adhoc/tables`), `fieldTypes` | Thêm field `organization_id`, `created_time`, `table_status`, `primary_keys`, `order_bys`, `is_nullable`, `default_value`, ... cho màn sửa schema; giữ `json` gốc của cột để PUT không mất field |
| Calculated / measure, xoá bảng, update query | `core/schema/SchemaEditService`, `features/chart-builder/field-actions` (`FormulaFieldDialog`, Monaco, danh mục hàm theo connector, `UpdateTableQueryDialog`) | Dùng lại dialog; tab Measure / Calculated chỉ là danh sách + mở dialog |
| Monaco | `features/chart-builder/field-actions/editor` (`CodeEditor`, `LazyCodeEditor`, `monaco.ts`) | Chuyển lên `shared/code-editor/` (feature thứ hai cần), thêm ngôn ngữ SQL và completion provider cho bảng / cột |
| Chạy query, bảng kết quả | `core/query/QueryService` (`chart/query`, `query/csv|xlsx`), `QueryRequest` biết `raw_query_setting`, renderer flat table có phân trang server (M2), `tableSort` (M4a) | Hàm thuần dựng request cho preview và raw query; không đi qua controls của dashboard |
| Chart trong Query Editor | ChartBuilder (`features/chart-builder`), `adhocTable` trong `useBuilderSession` | Tách `ChartBuilderHost` khỏi giả định "dashboard đang mở ở edit mode": host cho analysis (lưu bằng `widgets/*`) và cho query chưa lưu (giữ widget trong state) |
| RLS Custom filter | Zone Filter của ChartBuilder (CB4, nhóm AND/OR, trình sửa condition) | Tách trình sửa filter của zone Filter để dùng được ngoài modal builder |
| Analysis đã lưu | `core/dashboard` (`DashboardService.get`, `widgets/*`), `features/dashboard/access` (quyền, password), `features/directory/dialogs` (`useFolderPicker`, `NameModal`) | Dùng lại nguyên |
| Share database | `features/share/ShareModal`, `core/share` | Endpoint khác (`databases/{db}/share/*`) và không có link / password: cho `ShareModal` nhận một adapter |
| Relationship | `core/relationship` (đã có global), `features/dashboard/relationship` (React Flow) | Tách phần chung lên `shared/relationship/`, thêm thêm / xoá bảng, nguồn và hàm lưu truyền vào |
| Listing | `core/listing`, `shared/listing` (`useListingState`, debounce search, `listingPagination`) | Listing database phân trang ở client: chỉ dùng lại phần UI |

## Quyết định (2026-10-30)

- **Phạm vi**: Databases, Schema (kể cả RLS), Query Editor, Relationship. Không port: AI (`//@ai`, AI description), rename
  (v1 không có, server cũng không có endpoint rename database), AI prompt từ cây.
- **Delete ở All**: v1 xoá hẳn. Dự định chuyển vào Trash bằng `PUT databases/{db}/remove` nếu server làm được, không thì
  giữ như v1 và ẩn Trash. **DW0: server không có trash**, nên Delete xoá hẳn (hỏi xác nhận) và không có trang Trash
  (`/data-warehouse/databases/trash` chuyển về `all`).
- **Auto-save của Query Editor**: v1 lưu mỗi 5s, luôn vào widget 0. v2 **bỏ auto-save**, Save / Ctrl+S
  tường minh, nút hiện `Save*` khi có thay đổi, hỏi khi rời trang (`useBlocker` như M6). Lý do: auto-save ghi đè analysis
  dùng chung khi người khác đang xem, và v1 lưu sai widget.
- **Add Chart To Dashboard**: tính năng riêng, khá nặng (tạo input filter, tab widget, `parameter_widget_ids`). Để sau
  cùng (DW12), có thể bỏ nếu không ai dùng. **Đã bỏ ở DW12.**
- **Kiểm quyền ở client**: v1 không kiểm. v2 giữ như v1 (server quyết, hiện message lỗi của server), riêng
  analysis đã lưu thì kiểm quyền dashboard như M5a.
- **Một cây database dùng chung** (`features/data-warehouse/database-tree`): dữ liệu bằng TanStack Query (danh sách short
  info, mỗi database một query khi mở), không store toàn cục; mỗi màn truyền vào những gì nó cần (`onSelectTable`,
  `tableActions`, `columnActions`, `draggableTables`, `selected`). Thay Provide/Inject của v1.
- **Không tải toàn bộ schema lúc mở Query Editor**: autocomplete dùng các database đã có trong cache; gõ `db.` thì tải
  database đó (`GET databases/{db}`) rồi gợi ý. Bỏ `multi_gets` theo lô.
- **Preview dữ liệu bảng** (Table Data) và **kết quả query**: request dựng bằng hàm thuần (`tablePreviewQuery(table, page, sort)`,
  `rawQueryRequest(sql, params, page)`), không đi qua controls của dashboard (sửa bug filter rò qua id `-2`). Preview cho
  sort theo một cột như M4a.
- **Parameters**: map `parameters` gửi lên luôn dựng từ `options.query_parameter` (tên đúng như gõ), không đọc
  `setting.parameters` đã lưu (key bị v1 đổi, DW0 đã xác nhận). Giá trị text escape `'` thành `''`, rồi escape `\` và `$`
  vì server thay bằng `String.replaceAll` (xem DW0). Hàm thuần `syncParams(sql, params)`, `paramValue(param)`, có test.
- **`LIMIT`**: dùng đúng luật của server (` limit ` có khoảng trắng hai bên, không phân biệt hoa thường): SQL có `limit`
  thì không phân trang và hiện số dòng nhận được, vì `total` server trả là số dòng khi bỏ `limit`.
- **Lưu analysis**: Save ghi widget của tab đang sửa query (widget 0 là query chính, tab chart giữ `sql_views` của nó),
  không bao giờ gửi `parameter_widget_ids`. Create Table / Update Table không đổi text trong editor; cả hai cùng thay
  parameter như nhau.
- **Schema edit**: form sửa schema là react-hook-form + zod (`useFieldArray`), cột khớp theo index ổn định (key riêng
  cho cột mới), Save lỗi thì giữ nguyên form. Cột giữ `json` gốc và ghi đè phần sửa (như `Widget`, `DataSource` của DI1)
  để PUT không làm mất `primary_keys`, `order_bys`, `input_formats`, `is_encrypted`, ...
- **RLS**: một form cho cả danh sách (`useFieldArray`), validate đủ 6 operator, xoá chỉ ở edit mode, rời tab RLS khi có
  thay đổi thì hỏi. Lưu là thay cả tập như server.
- **Relationship**: tách `features/dashboard/relationship` thành phần chung ở `shared/relationship/` (canvas, node, edge,
  control bar, utils) với adapter `{ load, save, allowTableEdit }`. Global thêm bảng bằng cách thả từ cây (vị trí qua
  `screenToFlowPosition`), xoá bảng xoá luôn vị trí của nó, key vị trí giữ format của v1 để v1 và v2 đọc được của nhau.
- **Vị trí code**:

  ```
  src/core/schema/              mở rộng: DatabaseService (my_data, create, delete),
                                TableService (create, update schema, from_query), DatabaseShareService
  src/core/rls/                 RlsPolicy, RlsPolicyService (policies/list, PUT policies)
  src/core/query/rawQuery.ts    raw query request, parameters (thuần); analysis ↔ dashboard JSON làm ở DW11
  src/shared/code-editor/       Monaco chuyển từ chart-builder, thêm SQL completion
  src/shared/relationship/      phần chung của relationship editor
  src/features/data-warehouse/  layout/, database-tree/, databases/, schema/, rls/, query-editor/, relationship/
  ```

  Tên `data-warehouse` theo path của v1 (không dùng `data`, bị `.gitignore`).

## Phát hiện ở DW0 (2026-10-30)

Chạy trên docker local (warehouse MySQL), bằng script gọi API và bằng v1 điều khiển qua Playwright (analysis). Request và
response lưu ở `src/core/schema/warehouse.fixture.json`. Không request nào cần `DI-SERVICE-KEY` hay `admin_secret_key`.

- **Không có trash.** `SchemaModule` của server dùng `MySqlSchemaMetadataStorage`, trong đó `remove` và `restore` trả
  `true` mà không làm gì, `databases/trash` luôn rỗng (bản SSDB có trash thật nhưng không được dùng). Đây là server bản
  open source, không chỉ stack local.
- **`databases/my_data`** bỏ qua `from` / `size` (luôn trả hết, `total` là số phần tử), đã lọc các database ẩn theo
  `hidden_db_name_patterns` (`etl_<n>`, `preview_etl_<n>`) nhưng vẫn có `mysql`, `sys`, `information_schema`,
  `performance_schema` (v1 cũng hiện). `owner` chỉ có khi `creator_id` khớp một user: database có sẵn trong warehouse
  không có owner, database tạo qua API có. `GET databases` không có `owner`; `multi_gets` có `{ database, owner? }`.
- **Display name của database và bảng không được lưu** (MySQL storage): `POST databases` với `display_name: "DW0 Probe"`
  trả `display_name: "dw0_probe"`; bảng cũng vậy, kể cả bảng tạo từ query. Display name, description, default value của
  **cột** thì lưu được.
- **PUT schema** (`{ table_schema }`) chạy thật: đổi kiểu cột đổi luôn kiểu trong MySQL (`double` → `longtext`), thêm cột
  có default value, đổi display name của cột (v1 khoá ô này; server cho sửa). Response là bảng đầy đủ, có thêm
  `partition_by`, `temporary`, `table_status` không có trong response tạo bảng.
- **`from_query`**: `view` tạo và ghi đè (`is_override: true`) được; tên trùng thì 400 `table big_qty already exist in db
  dw0_probe`; `materialized` thì **501 `Unsupported table type materialized`** trên MySQL; SQL sai thì 500 với message
  của database (đôi khi khó hiểu: `No database selected`).
- **`chart/query` với `raw_query_setting`**:
  - Server bọc SQL thành `select * from (<sql>) as v limit <size> offset <from>`, nên hai câu lệnh hay DDL đều lỗi cú
    pháp: editor chỉ chạy được một câu `select`.
  - SQL khớp regex ` limit ` (không phân biệt hoa thường) thì server không phân trang, nhưng `total` vẫn là số dòng khi
    bỏ `limit` (5 thay vì 3). `limit` trong subquery hoặc trong chuỗi (`'no limit 5'`) làm server cắt SQL sai và lỗi.
  - Response `json_table_response`: `headers` (`key` là `"0"`, `"1"`, …, `label` là tên cột), `records` là chuỗi
    (`"1"`, `"true"`, `"2026-10-01 08:00:00.0"`).
  - **Parameters** (`QueryParser.applyParameters`): regex `\{\{\s*<key>\s*\}\}` (key không escape), thay bằng
    `String.replaceAll`, nên `\` và `$` trong giá trị là ký tự đặc biệt (`'O\'Brien'` thành lỗi cú pháp). `'O''Brien tea'`
    chạy đúng. Parameter thiếu trong map thì `{{x}}` còn nguyên trong SQL và lỗi cú pháp. List gửi `1,3` hay `'1','3'`
    đều được. Key lấy từ map `parameters` ở ngoài cùng của request.
  - v1 thực tế gửi SQL ở cả `sql` lẫn `sql_views[0].query.query` (alias ngẫu nhiên `view_xxxxxxxxxx`), thêm `" \n"` vào
    cuối, `options: {}`, và parameter rỗng thành `''` (`qty > ''` trên MySQL trả mọi dòng).
  - **Đã xác nhận bug key của v1**: với `{{minQty}}`, `parameters` ngoài cùng có `minQty` nhưng `query_setting.parameters`
    (phần được lưu) thành `min_qty`.
- **Chuỗi tiếng Việt trong SQL không khớp**: `where name = 'Phở'` trả 0 dòng dù dữ liệu đúng UTF-8 (`hex` khớp, `like 'Ph%'`
  ra dòng đó). Filter `in` của chart cũng vậy. Cùng nợ backend với DI8 (charset của kết nối JDBC tới warehouse).
- **Preview bảng** bằng `group_table_chart_setting` với một `select` mỗi cột chạy được, header `key` là hash, sort bằng
  `sorts: [{ class_name: "order_by", order, function: { class_name: "select", field } }]`.
- **Share database**: ba endpoint chạy như mô tả. `permissions` trong `share/list` có tiền tố org
  (`0:database:view:dw0_probe`), còn request gửi tên action ngắn (`view`, `download`, …). Như M7b, `share/update` từ chối
  mọi quyền ngoài `view` với user không thuộc nhóm Editor (400 `Target user is not an editor…`), kể cả View & Download;
  `share` (tạo) thì không kiểm. Id share là chuỗi (`s_5`). `share/database/{db}` (endpoint chung) trả 500. Viewer được
  share `view` thấy database trong `my_data` và `GET databases`, sửa hay xoá thì 403.
- **RLS**:
  - `policies/list` và `PUT policies` (cần `rls:view:*` / `rls:edit:*`) chạy; PUT thay cả tập, policy có `policy_id`
    cũ giữ id, `-1` được cấp id mới, policy vắng mặt bị xoá. **`name` không được lưu** (model của server không có field
    này). `user_attribute: null` bị bỏ khỏi response.
  - **Áp dụng RLS hỏng trên MySQL**: mọi query (raw SQL lẫn object query) của user bị một policy nhắm tới đều 500 (lỗi
    cú pháp quanh alias `tbl_xxxxxx`, hoặc `Every derived table must have its own alias`). Giá trị trong condition của
    policy không được escape (`O'Brien tea` làm vỡ SQL); filter `in` thường thì có escape. Policy không có `user_ids` và
    `user_attribute` không áp vào ai. Nợ backend; DW8 làm phần quản lý policy, phần thực thi không kiểm được trên stack
    này.
- **Relationship global**: `GET` (rỗng là `{ views: [], relationships: [], extra_data: {} }`), `POST` → `{ success:
  true }`, `DELETE relationships/global` có. Server cấp `alias_name` (`tbl_<hash>`) và lưu `extra_data` nguyên văn (key
  thừa vẫn còn). Dashboard chưa lưu relationship riêng thì `relationships/{id}` trả bản global.
- **Analysis của v1** (`dashboards/create`): widget `class_name: "chart_v3"`, `extra_data.current_chart_type: "table"`,
  setting `raw_query_setting` có `options` là `table_chart_setting` đầy đủ kèm `raw_query` và `query_parameter: [{
  display_name, value_type, value, list }]`; `directory_type: "queries"`, `setting` của dashboard mặc định. Mở lại `?adhoc=`
  gọi `dashboards/{id}`, `get_directory_id`, `directories/{id}`, `directories/{id}/parents`. **Auto-save** mỗi khoảng 5s
  đã thấy thật: `PUT dashboards/{id}/widgets/{wid}/edit` sau khi sửa text.

Dữ liệu để lại cho các bước sau: database `dw0_probe` (bảng `products` 5 dòng có tiếng Việt và `O'Brien tea`, view
`big_qty`), analysis "DW0 Analysis" (dashboard 5) trong My Data, user `dw0.viewer@example.com` / `123456` (nhóm Viewer)
để thử share. Policy, share và relationship global đã trả về như cũ.

## Quyết định ở DW1 (2026-10-30)

- **`TableDefinition`** (`core/schema/TableDefinition.ts`) là model riêng cho trang Schema, không mở rộng `TableSchema` mà
  ChartBuilder đang đọc. Bảng và từng cột giữ `json` gốc; ghi thì merge phần sửa lên đó, nên PUT gửi lại nguyên
  `primary_keys`, `order_bys`, `partition_by`, measure, calculated column. Cột **đổi kiểu** chỉ giữ các key chung của mọi
  loại cột (`name`, `display_name`, `description`, `is_nullable`, `is_encrypted`, `is_private`, `default_value`,
  `default_expression`), vì server đọc cột theo `class_name`; description rỗng và default value chưa đặt thì bỏ khỏi
  JSON. Bảng đọc từ fixture ghi ra đúng bằng JSON của server (test `toStrictEqual`).
- **Service** (bind trong `WarehouseModule` và `RlsModule`, đều trên `ApiClient`, không header bí mật nào):
  - `DatabaseService`: `listMyData` (một request, không phân trang), `create`, `delete`. `DatabaseEntry` có `owner`
    khi server trả.
  - `TableService`: `getTable`, `createTable` (`tbl_name`, `primary_keys: []`, `order_bys: []` như request DW0),
    `updateTable` (`{ table_schema }`), `createTableFromQuery` (`is_override: false`). Ghi đè query của view và xoá bảng
    vẫn ở `SchemaEditService` (CB8); `tablePath` của nó được export để dùng chung.
  - `DatabaseShareService`: như `ShareService` nhưng theo tên database, không có link. Trả `ResourceSharing` có sẵn
    nên `ShareModal` dùng lại được ở DW5.
  - `RlsPolicyService`: `list`, `put` (thay cả tập, trả lại danh sách đã lưu). `RlsPolicy` không có `name` (server
    không lưu); `conditions` là JSON thô của trình sửa filter; `ALWAYS_TRUE` / `ALWAYS_FALSE` cho View All / View
    Nothing; operator lạ đọc thành `IsNull`.
- **Parameters** (`core/query/queryParameters.ts`, dùng chung với dashboard):
  - `formatParamValue` nhân đôi `'` và escape `\`, `$` (kiểm trên server: `O'Brien`, `US$ 5`, `a$1b` ra đúng). Dấu `\`
    đơn vẫn bị MySQL hiểu là ký tự escape trong chuỗi (`back\slash` thành `backslash`); tuỳ connector nên không xử lý.
  - `storedParameters` lấy từ `query_parameter` trong viz options (cả dạng mảng của query editor lẫn dạng map của
    builder v1), chỉ dùng `setting.parameters` khi không có. Đây là thay đổi cho cả chart trên dashboard: trước đây v2
    ưu tiên `setting.parameters` như v1, nên `{{minQty}}` không được thay.
- **`core/query/rawQuery.ts`**: `parameterNames` (tên chỉ gồm ký tự word, như server thay được), `syncParameters`,
  `parameterValues`, `hasLimit` (đúng regex của server), `rawQuerySetting`; request dựng bằng `toQueryRequestJson` có
  sẵn. Phần analysis ↔ dashboard JSON để DW11.
- **`fakeHttp`** chuyển từ `core/ingestion/testing.ts` sang `src/test/fakeHttp.ts`: module thứ hai cần nó.

## Quyết định ở DW2 (2026-10-30)

- **Routes** (`app/router.tsx`, `warehouseRoutes`) ở path của v1, không sau feature flag (v1 không tắt Data Warehouse):
  `/data-warehouse/databases/all`, `schema`, `query-editor`, `relationship`, page lazy load. `/data-warehouse`,
  `/data-warehouse/databases`, `/data-warehouse/databases/trash` và mọi `/data-management/*` chuyển về listing.
  `/data-warehouse/data-cook` vẫn Not found tới Phase 7.
- **Không có sidebar All Database / Trash**: không có trash thì sidebar chỉ còn một mục. Trang listing chiếm cả chiều
  rộng, header "All Databases" như v1.
- **Không có layout chung cho `/data-warehouse`**: mỗi trang tự render header (`features/data-warehouse/warehouse.utils.ts`
  giữ tên, icon, path của từng trang như v1). Khung chia đôi cây database / nội dung làm cùng cây ở DW3.
- **`PageHeader`** (icon, tiêu đề, action) chuyển từ `features/ingestion/layout/IngestionPageHeader` sang
  `shared/layout/PageHeader`, nhận `icon` và `title` thay cho section của Ingestion.
- Các trang hiện chỉ có header. Đã kiểm bằng Playwright trên `pnpm dev`: redirect, menu Data Warehouse sáng đúng mục,
  không lỗi console.

## Quyết định ở DW3 (2026-10-30)

- **Một cây cho ba trang** (`features/data-warehouse/database-tree/DatabaseTree`), nhận hai prop: `selection`
  (`dbName`, `tableName` đang xem, dòng được tô) và `handlers` (`onSelectDatabase`, `onSelectTable`, `onSelectColumn`,
  menu bảng / cột qua `tableActionsOf` + `onTableAction`, `columnActionsOf` + `onColumnAction`, `draggableTables`). Mỗi
  trang chỉ truyền thứ nó cần: Schema chọn database / bảng và có menu, Query Editor chọn cột để chèn, Relationship kéo
  bảng. Thay `Provide/Inject` và store toàn cục của v1.
- **Dữ liệu** qua `schemaQueries` có sẵn của ChartBuilder (`GET databases`, `GET databases/{name}`), không thêm cache
  riêng. Database chỉ tải khi mở và giữ trong danh sách đã tải, nên tìm kiếm vẫn thấy bảng của database đã đóng (v1 chỉ
  tìm trong database đã tải). Database đang tải có spinner riêng, lỗi hiện ngay dưới database đó. Refresh làm mới mọi
  query schema (`schemaKeys.all`).
- **Tìm kiếm** như v1: nút kính lúp mở ô tìm, chờ 300 ms; database khớp tên thì hiện đủ bảng, không thì hiện database có
  bảng khớp và tự mở nó. Đóng ô tìm thì xoá từ khoá.
- **Bảng**: mũi tên mở cột; tên bảng gọi `onSelectTable` nếu trang có, không thì cũng mở cột. Cột theo thứ tự cột thường,
  calculated, measure (hai loại sau có nhãn), icon theo kiểu. Kéo bảng dùng HTML drag and drop với type riêng
  `application/x-rocketbi-table` (`tableDrag.ts`), để DW9 thả lên React Flow.
- **Tạo database** (nút +): tên gõ vào được chuẩn hoá như v1 (chữ thường, bỏ dấu tiếng Việt, `_`) và hiện trước "Will be
  created as `don_hang`"; không cho tên rỗng sau chuẩn hoá, bắt đầu bằng số, hoặc trùng. Tạo xong làm mới danh sách và
  gọi `onSelectDatabase`. Đã thử tạo thật trên stack local rồi xoá.
- **Khung chia đôi** (`layout/WarehouseSplitLayout`): antd `Splitter`, cây rộng 340px, kéo được từ 220px tới 50%, gập
  được (thay "◀▶" của v1). Dưới 768px cây nằm trên, cao tối đa 40% màn hình. Đổi qua lại mốc 768px thì cây mount lại và
  mất trạng thái mở / tìm.
- **Nút trong cây** kế thừa `font-family` / `font-size` của trang: Tailwind chạy không có preflight nên `<button>` dùng
  font mặc định của trình duyệt (13px). Cây field của ChartBuilder cũng bị vậy, chưa sửa.
- **Chuyển lên `shared/`** vì giờ có feature thứ hai cần: `toIdentifier` (`shared/schema/identifier.utils`, từ CSV),
  `useDebouncedValue` (`shared/hooks`, từ Share), `useMediaQuery` (`shared/hooks`, phần chung của `useIsMobile` của
  dashboard), `toErrorMessage` (`shared/http/errorMessage`, hai bản giống hệt ở Ingestion và Data Source setup),
  `ActionMenuView` cùng `ActionItem` (`shared/menu`, từ cây field của ChartBuilder).
- Schema, Query Editor và Relationship hiện có header, cây và khung trống bên phải. Đã kiểm bằng Playwright trên
  `pnpm dev` (1440px và 375px): mở database, mở bảng, tìm, tạo database, không lỗi console.

## Quyết định ở DW4 (2026-10-30)

- **Listing ở client** (`features/data-warehouse/databases`): một request `databases/my_data` (query `warehouseKeys.databases`),
  search khi gõ (tên hiển thị hoặc tên, không phân biệt hoa thường; v1 chỉ tên hiển thị), sort và phân trang bằng antd
  `Table` trên trình duyệt (20 / 50 / 100 dòng, "Total: N"). Mặc định sort theo tên như v1; v2 cho sort cả Owner và
  Created Time (v1 tắt sort mọi cột).
- **Cột** như v1: Name (icon database + tên hiển thị), Owner (avatar + tên, từ `md`; không có owner thì creator id, rồi
  "Unknown" như v1), Created Time (`MMM DD, YYYY hh:mm A`, từ `sm`), Action. Nút Share của v1 làm ở DW5.
- **Click dòng** mở `/data-warehouse/schema?database=<name>` như v1.
- **Delete**: câu xác nhận của v1 ("permanently delete"), `DELETE databases/{name}`, toast khi xong; lỗi của server hiện
  thành toast (viewer bị 403). Listing và cây database (`schemaKeys.databases`, query của database đó bị bỏ) chỉ làm mới
  sau khi server xoá xong, không xoá trước như v1. Tạo database từ cây cũng làm mới listing.
- Trạng thái rỗng "Your database is empty" như v1, "No databases found" khi search không ra, lỗi có Retry.
- Đã kiểm bằng Playwright trên `pnpm dev` (1440px và 375px): listing khớp v1, xoá thật một database tạo tạm, click dòng
  sang Schema, không lỗi console.

## Quyết định ở DW5 (2026-10-30)

- **Một `ShareModal` cho directory và database.** `ShareTarget` thành union `directory` (id số) | `database` (id là tên).
  Phần people đi qua `SharePeopleApi` (`features/share/people/sharePeopleApi.ts`): directory dùng `share/directory/{id}`,
  database dùng `databases/{name}/share/*` (`DatabaseShareService`). Link anyone và password chỉ có ở directory: với
  database hai hook đó chạy ở trạng thái tắt, và `applyShare` dừng sau phần people.
- **Mức quyền** của database: Edit, View, Remove access. v1 chỉ cho View & Download trên directory, dashboard, query; DW0
  cũng thấy server từ chối `download` khi sửa share của user ngoài nhóm Editor. `shareLevelOf` nhận được loại `database`
  và id dạng chuỗi.
- **Chỉ gửi thay đổi thật**, như M7b: không thay đổi thì không request nào, Remove access thì `share/revoke`. Đóng dialog
  là bỏ hết thay đổi (v1 reset nhầm store nên thay đổi dở rò sang lần share sau).
- **Nút Share** trên từng dòng của listing, trước nút Delete như v1; click không mở database.
- `DatabaseShareService` được bind trong `renderAppAt` và các test đã dựng container cho Share.
- Đã kiểm bằng Playwright trên `pnpm dev`: share `dw0_probe` cho user Viewer (View), mở lại thấy user và mức quyền, Remove
  access rồi Apply; `share/list` xác nhận không còn ai. Không lỗi console.

## Quyết định ở DW6 (2026-10-30)

- **URL** như v1: `?database=&table=`, ghi bằng `replace`. Không có `database` thì mở database đầu tiên (chỉ hiển thị, không
  ghi lại URL); `table` mà không có `database` bị bỏ qua. Chọn trên cây hoặc trong danh sách bảng đều đổi URL.
- **Xem database** (`schema/database-view`): danh sách bảng từ query schema của cây (không tải lại), search bảng, menu
  Action: Share Database (DW5) và Delete Database (`useDeleteDatabase` của DW4, rồi về database đầu tiên). Cột **Name,
  Type (Table / View), Columns, Action** thay cho Owner và Created Time của v1: server không trả owner hay thời gian tạo
  của bảng (v1 hiện "Unknown" và thời gian của database cho mọi bảng). Click dòng mở bảng. Nút "New table" làm ở DW7.
- **Xem bảng** (`schema/table-view`): breadcrumb "database › bảng" (database click được), menu Action: Query table,
  Update schema by query (chỉ view / materialized), Delete table. Bảng đọc qua `TableService.getTable` (có nullable,
  description, default value), poll 30s khi `table_status` là `Processing` và hiện thông báo. Nút Edit làm ở DW7.
- **Tab** chỉ có Table Schema và Table Data; Measure Schema, Calculated Field (DW7) và RLS (DW8) thêm khi làm tới.
  - Table Schema: Column (n), Display Name, Nullable, Type (nhãn của v1), Description, Default Value; cột theo thứ tự của
    bảng (v1 xếp theo tên); search theo tên hoặc tên hiển thị. Số cột chỉ đếm cột thật (v1 đếm cả cột materialized ẩn).
  - Table Data: `group_table_chart_setting` một `select` mỗi cột thật (`tablePreviewRequest`), phân trang server 20 / 50 /
    100, sort một cột trên server khi click header, giữ trang cũ trên màn hình khi tải trang mới. Không gửi gì của
    dashboard (v1 gửi kèm filter của dashboard mở gần nhất qua id `-2`). Giá trị hiện như server trả (v1 format số thành
    `1.00`).
- **Delete table** từ menu Action, nút trên dòng và menu của bảng trên cây: câu xác nhận của v1, `DELETE` rồi làm mới
  database và về view database. Cache của bảng (và của database khi xoá database) chỉ được đánh dấu cũ (`refetchType:
  'none'`), không gỡ: gỡ khi view còn mở làm nó tải lại một bảng đã mất (404).
- **Query table / Update schema by query** mở `/data-warehouse/query-editor?database=&table=` và `?mode=update&...` như
  v1; Query Editor đọc các tham số này từ DW10.
- **Test**: `renderAppAt` bind thêm fake `TableService`, `SchemaEditService`. `asyncUtilTimeout` của Testing Library nâng
  lên 3s trong `src/test/setup.ts`: test đầu tiên của mỗi file chạy qua route thật phải tải chunk lazy, quá 1s khi cả bộ
  test chạy song song (lý do `DirectoryListingPage.test` thỉnh thoảng hỏng từ DW1).
- Đã kiểm bằng Playwright trên `pnpm dev`: database đầu tiên mặc định, mở bảng, search cột, Table Data sort giảm dần
  theo Qty, Query table, menu của view có Update schema by query, xoá thật một view và một database tạo tạm. Không lỗi
  console.

## Quyết định ở DW7 (2026-11-01)

- **Sửa schema** (`schema/schema-edit`): nút Edit ở tab Table Schema, chỉ bảng `default` / `materialized` (v1
  `isReadonlyTable`), ẩn dưới 768px như v1. Form react-hook-form + zod (`useFieldArray`): cột có sẵn sửa display name (v1
  khoá, server cho sửa: DW0), nullable, type, description (≤255), default value; cột mới có thêm tên (chữ, số, `_`, không
  bắt đầu bằng số, không trùng tên nào của bảng kể cả measure / calculated) và bỏ được trước khi lưu. Không xoá cột có
  sẵn. Dòng `i` của form là cột `i` của bảng (không khớp theo tên như v1), cột giữ `json` gốc nên PUT giữ `primary_keys`,
  measure, calculated column (đã thử trên server).
  - Default value theo kiểu: Select True / False, InputNumber, Input, DatePicker (có giờ với `datetime*`). Đổi kiểu sang
    nhóm khác thì xoá default value. Cột date gửi timestamp ms kèm `input_as_timestamp: true` (`columnDefinitionToJson`),
    server lưu theo UTC; tab Table Schema hiện default của cột date thành ngày giờ.
  - Ô Type gõ để tìm (15 kiểu). Kiểu ngoài danh sách (array, nested) không đổi được.
  - Save có đổi kiểu thì hỏi bằng câu của v1. Lỗi thì form giữ nguyên và hiện message của server (v1 về view mode trước
    rồi mới PUT, lỗi là mất). Lưu xong ghi bảng server trả vào cache và làm mới database của cây.
  - Đang sửa thì các tab khác bị khoá; rời trang (kể cả chọn bảng khác trên cây, vì đổi `?table=`) hay Cancel khi có thay
    đổi thì hỏi bằng câu của v1. `features/data-warehouse/useUnsavedGuard` dùng chung cho DW7, DW8, DW9.
- **Tạo bảng**: nút "New table" ở view database (ẩn dưới 640px như v1) mở modal tên: bắt buộc, ≤250 ký tự, không có
  `\/?*"<>:|`, không trùng; tên lưu là `toTableName` (chữ thường, bỏ dấu tiếng Việt, `_`) và hiện trước "Will be created as"
  (v1 dùng regex giữ cả dấu ngoặc). Rồi tới form cột (một cột string như v1), Create gọi `POST databases/{db}/tables` và mở
  bảng mới. Bản nháp gắn với `location.key` (`useTableDraft`): điều hướng nào cũng kết thúc nó, sau khi hỏi.
- **Measure Schema, Calculated Field** (`schema/formula-columns`): hai tab liệt kê `expression_columns` /
  `calculated_columns` của bảng đang mở (đọc từ `json` của `TableDefinition`), search, nút Add, click dòng hoặc nút Edit để
  sửa, nút Delete (câu xác nhận của CB8, đúng loại: v1 ghi "measure field" cho calculated). Ẩn dưới 768px như v1. Hiện
  thêm cột Expression; bỏ Nullable, Default Value, Encryption của v1 (giống nhau với mọi formula).
- **Dùng lại `FormulaFieldDialog` của CB8** (import từ `features/chart-builder`, chưa chuyển lên `shared`). Không dùng được
  `useFieldActions` vì nó làm mới builder; trang Schema có `useFormulaColumns` riêng, sau mỗi thay đổi làm mới bảng và
  database của cây. Các tab lấy action qua `FormulaColumnsContext` thay vì truyền qua bốn tầng.
- **Menu trên cây** (`useSchemaTreeHandlers`): bảng có Add Calculated Field, Add Measure, Delete table; measure và
  calculated column có Edit / Delete (v1 click chuột phải). Cột thường không có menu.
- `FormField` (shared) nhận `className` (`mb-0` cho ô trong bảng). Default value của tab Table Schema định dạng theo kiểu.
- Đã kiểm bằng Playwright trên `pnpm dev` (1440px và 375px) với bảng `dw0_probe.dw7_probe`: sửa description, đổi `datetime` →
  `datetime64` (có xác nhận), thêm cột `bool` default `true`, server trả đúng và giữ measure / calculated; mở dialog Edit
  Measure; menu bảng trên cây; tạo bảng "DW7 Created" thành `dw7_created` rồi xoá; mobile chỉ còn hai tab và không có Edit.
  Không lỗi console.

## Quyết định ở DW8 (2026-11-01)

- **Tab RLS** (`schema/rls`), cả trên mobile như v1. View mode là bảng đọc (`RlsPoliciesView`): Attribute Name, Condition
  bằng chữ (`in north, south`), Filters (View All, View Nothing, hay filter bằng chữ: `Qty greater than 1 or Name in Phở`).
  "Edit RLS" mở form của cả danh sách (react-hook-form + zod, `useFieldArray`), Add RLS / Cancel / Save như v1.
- **Không có ô chọn user**: v1 chỉ sửa user attribute và filter. Policy có `user_ids` (tạo qua API như ở DW0) giữ nguyên và
  hiện "N users".
- **Validate** (v1 `ensurePolicy` chỉ kiểm attribute rỗng, Contain và Equal): cần attribute name trừ khi policy có user; equal
  / not equal cần một giá trị, in / not in cần ít nhất một; cần chọn filter. Policy không nhắm tới ai (như policy thứ ba của
  DW0) không lưu được, phải xoá hoặc điền.
- Attribute name snake_case hoá khi rời ô (v1 hoá khi gõ nên không gõ được khoảng trắng). Giá trị của in / not in là tags
  (Enter, `,`, `;` như v1), chỉ gửi giá trị operator đọc (null check gửi `[]`).
- Xoá policy chỉ ở edit mode, không hỏi (Cancel trả lại tất cả). Policy mới mặc định `in` và View All (v1 `IsNull` và chưa
  có filter).
- **Custom filter** (`RlsFilterModal`): v1 mở cả ChartBuilder chỉ để có zone Filter. v2 mở modal nhỏ với nhóm AND (OR giữa
  các nhóm), mỗi condition dùng `ConditionItemView` và `ConditionEditor` của CB4. Thêm condition bằng menu phẳng các cột của
  bảng (không có submenu theo bảng như builder). Condition chưa có giá trị bị bỏ khi Apply, Apply khoá khi không còn
  condition nào.
  - `ConditionEditor`, `useConditionEditor`, `useColumnValues` không còn đọc `useBuilder`: nhận `context` (`controls`,
    `sqlQueryOf`, `dashboardId`). ConfigPanel truyền từ builder, RLS truyền `controls: []`.
  - Policy lưu condition của server; mở lại thì chuyển ngược thành `ConditionData` (`conditionDataOf`, ngược với
    `conditionOf`): lớp tìm theo family của field (`less_than` là Earlier Than với date, Less Than với số), `and` thành một
    nhóm, condition lẻ thành nhóm riêng. Cái không đọc được (`or`, `dynamic_condition`, lớp lạ) được đếm và cảnh báo rằng
    Apply sẽ thay chúng. Ghi ra vẫn như v1: mỗi nhóm một `and` (`filtersOf`); `is_include_null: false` không được ghi lại.
- Save thay cả tập (`PUT policies`), ghi kết quả vào cache và làm mới Table Data như v1. Không kiểm được việc áp RLS trên
  MySQL (DW0).
- Đã kiểm bằng Playwright trên `pnpm dev` với `dw0_probe.products`: thêm hai policy (`sales_region` in north, south với
  filter `qty > 1`; `dept` equal ops với View Nothing), giá trị cột tải từ server trong trình sửa condition, lưu, server trả
  đúng; policy trả về rỗng như trước. Không lỗi console.

## Quyết định ở DW9 (2026-11-01)

- **Phần chung của relationship editor** chuyển sang `shared/relationship/`: canvas, node, edge, control bar, CSS, các utils
  và `useRelationshipEditor`, `useRelationshipEditActions`, `useCanvasControls`, `useFullscreen`, fixture. Adapter gồm hai
  phần: `useRelationshipEditor(data, { editable, allowTableEdit })` và `RelationshipSaver` (`mutate` + `isPending` của
  mutation của từng nơi). Dashboard (`features/dashboard/relationship`) chỉ còn modal, query và container
  `RelationshipEditor` với `allowTableEdit: false`; hành vi M7c không đổi. `loadRelationshipData(load, schema)` dùng chung,
  `relationshipKeys` có `dashboard(id)` và `global`.
- **Trang Relationship** (`features/data-warehouse/relationship`): luôn ở chế độ sửa, `GET` / `POST relationships/global`.
  Cây database bật `draggableTables`; thả bảng lên canvas đặt nó dưới con trỏ qua `screenToFlowPosition` (lệch trái 40px
  như v1), kể cả khi canvas đã pan / zoom (v1 dùng offset trong panel). Cột lấy từ query schema của cây. Bảng đã có thì
  không thêm và báo "… is already on the canvas". Canvas rỗng có gợi ý kéo bảng.
- **Remove** trong menu bảng (chỉ ở global) xoá bảng cùng các join của nó. Save gửi `views` là các bảng trên canvas (bảng
  mới có `alias_name: ''` như v1; server cấp alias cố định theo bảng, `tbl_233445` cho `products`) và `table_positions` chỉ
  của các bảng đó, nên vị trí của bảng đã xoá đi theo (v1 giữ lại). Key vị trí vẫn là `camelCase(db + tbl)` của v1
  (`dw0Probeproducts`), v1 và v2 đọc được của nhau.
- **Dirty** so sánh join và vị trí theo bảng: thêm / xoá bảng là thay đổi, kéo bảng về đúng chỗ cũ thì không (React Flow bỏ
  qua bước di chuột đầu tiên của một lần kéo, nên kéo tay "về chỗ cũ" thường lệch vài px). Discard (hỏi trước) trả lại cả
  bảng, join và vị trí. Save xong lấy trạng thái hiện tại làm mốc mới (`markSaved`) và chỉ đánh dấu cũ các query
  relationship (`refetchType: 'none'`): refetch sẽ mount lại editor và mất pan / zoom.
- **Hỏi khi rời trang** có thay đổi chưa lưu bằng `useUnsavedGuard` chung của Data Warehouse (lời nhắn riêng "Leave without
  saving?"), kèm `beforeunload`. `leavesPage` nằm ở `warehouse.utils`.
- **Test**: `renderAppAt` bind `RelationshipService` bằng `fixtureRelationshipService()`, fixture có thêm bản global trong
  bộ nhớ.
- Đã kiểm bằng Playwright trên `pnpm dev` (1440px và 375px): thả hai bảng của `dw0_probe`, thả lại bảng đã có, nối `id`, Save,
  reload thấy lại, Remove, hỏi khi rời trang, Discard, kéo bảng về chỗ cũ. Global relationship trả về rỗng như trước. Không lỗi
  console. Trên 375px nút Save nằm dưới cùng, phải cuộn nội dung mới thấy (cây 40vh + canvas 50vh của khung chia đôi).

## Hiệu năng sơ đồ Relationship (2026-12-17)

Sơ đồ lớn làm trang đứng nhiều giây; trên MacBook M1 với dữ liệu thật trang bị treo rồi crash. Áp dụng cho cả trang Relationship
và cửa sổ Relationship của dashboard vì dùng chung canvas. Thiết kế và các cách đã loại:
`docs/superpowers/specs/2026-12-16-relationship-canvas-performance-design.md`.

- **Chỉ vẽ lại thứ thay đổi**: `createTableNodeBuilder` nhớ kết quả lần trước của từng bảng, nên bảng không đổi giữ nguyên
  object. `RelationshipCanvas` bọc `memo`; props truyền vào phải ổn định.
- **Chỉ vẽ trong màn hình**: `onlyRenderVisibleElements`. Save lấy từ state nên bảng ngoài màn hình vẫn được lưu. Ctrl+F của
  trình duyệt không tìm ra bảng ngoài màn hình.
- **Kích thước tính trong code** (`tableNodeLayout.utils`): mọi node có sẵn `measured` và `handles`. Thiếu `measured` thì Fit
  content phải chờ vẽ đủ mọi bảng; thiếu `handles` thì đường nối tới bảng chưa vẽ bị mất. CSS lấy chiều rộng và chiều cao dòng từ
  cùng file này.
- **Dưới 40% zoom chỉ vẽ tên bảng** (`TableOutlineView`), không nối cột được. Mỗi bảng tự đọc mức zoom qua `useZoomedOut`. Đừng đưa
  trạng thái này vào `data` hoặc loại của node: nó tới React Flow chậm hơn mức zoom một lượt render, nên Fit content vẽ đầy đủ cột
  của mọi bảng rồi bỏ ngay (tới 31.385 dòng).
- Khi qua mốc 40%, mọi node phải là object mới để React Flow lấy lại `handles` tính sẵn. Không có bước này thì zoom gần lại, cột chưa
  nối sẽ không nối được.

Đo bằng Chromium trên máy Linux, 500 bảng × khoảng 60 dòng, bản dev:

| | Trước | Sau |
|---|---|---|
| Mở trang, đứng lâu nhất | 5,3 s | 0,25 s |
| Kéo bảng ở 100%, p95 | 2,9 s | 17 ms |
| Zoom, p95 | 267 ms | 50–67 ms |
| Bấm Fit content, đứng lâu nhất | 0,6–2,1 s | 0,5–0,7 s |
| Bấm về 100% sau khi Fit, đứng lâu nhất | 0,4–0,6 s | 0,7–1,2 s |
| Sau Fit content: kéo bảng, p95 | 3,3 s | 17 ms |
| Sau Fit content: pan, p95 | 400 ms | 50 ms |
| Số phần tử sau Fit content | 196.308 | 7.898 |
| RAM của tab sau khi Fit, zoom vào và zoom ra | 2,0 GB | 0,8 GB |

Bản production: kéo, pan và zoom p95 đều 17 ms, Fit content đứng 0,1–0,2 s, RAM 1,5–1,7 GB còn 0,6 GB. Bấm về 100% chậm hơn trước vì các
bảng trong màn hình phải vẽ lại từ khung (production 0,4–0,5 s, trước 0,2–0,4 s).

Chưa kiểm trên M1: chưa tái hiện được cú crash, nên cần người có máy và dữ liệu thật xác nhận.

## Quyết định ở DW10 (2026-11-02)

- **Monaco chuyển lên `shared/code-editor/`**: `CodeEditor`, `LazyCodeEditor`, `monaco.ts`, `codeEditor.utils` (kèm kiểu
  `EditorLanguage`, `CompletionSpec`). Danh mục hàm theo connector, `formulaLanguage` / `queryLanguage` và
  `escapeIdentifier` vẫn ở `chart-builder/field-actions` (`useFunctionCatalog` đọc `features/data-source`); Query Editor
  import từ đó như DW7 dùng `FormulaFieldDialog`.
- **`CodeEditor` thêm**: `completionsAt` (gợi ý theo text trước con trỏ, có thể async), `triggerCharacters`, `onRun`
  (Ctrl/Cmd+Enter), `handleRef` (`insertText` ở mọi con trỏ, `selectedText`), `lineNumbers`, `className`. Phần đăng ký
  ngôn ngữ tách ra `useMonacoLanguage`.
  - **Monaco giữ text của nó**: `value` chỉ được đưa vào khi trang tự đổi (đổi tên / xoá parameter). Truyền `value` cho
    `@monaco-editor/react` làm mất phím khi gõ nhanh: trang render sau Monaco, và giá trị cũ ghi đè chữ vừa gõ (Playwright
    gõ `select` ra `seeti`). Giá trị editor đã gửi nằm trong hàng đợi tới khi quay lại qua props; giá trị khác là của trang.
    Áp dụng cho cả dialog formula của CB8.
- **Autocomplete** (`sqlCompletion.utils`): hàm và keyword theo connector, database, `db.table` và cột của các database
  đã tải; sau `db.` chỉ bảng của database đó (tải nó trước nếu chưa có), sau `db.table.` hay `table.` chỉ cột. Mỗi tên cột
  gợi ý một lần (v1 nhân đôi giữa các bảng), không gợi ý measure (không select được). Đọc cache schema lúc editor hỏi,
  không có state riêng.
- **Execute** (nút hoặc Ctrl/Cmd+Enter): chạy phần bôi đen của selection đầu, không có thì cả text; khoá khi text rỗng.
  `runnableSql` bỏ `;` ở cuối: server bọc SQL thành `(\n<sql>\n) as v` nên `;` làm lỗi cú pháp, còn comment `--` ở cuối
  thì không sao (đã thử trên server). Mỗi Execute là một run có id trong query key, nên chạy lại cùng SQL vẫn hỏi server.
  Không retry: lỗi gần như luôn do SQL, hỏi lại chỉ làm message chậm.
- **Kết quả**: bảng antd, cột theo `label` của header, phân trang server 20 / 50 / 100 ("Total: N"). SQL có `limit` gửi
  `from=-1,size=-1`, phân trang trên màn hình và hiện "N rows" là số dòng nhận được. Lỗi hiện message của server; chưa
  chạy thì hiện câu của v1. Không sort (v1 tắt). Đang tải trang mới vẫn giữ bảng cũ.
- **Parameters** (`parameters.utils`, `useQueryParameters`):
  - Lấy thẳng từ SQL khi gõ (v1 chờ 1s), định nghĩa giữ theo tên, parameter mới là text. Giá trị đang dùng tách khỏi
    default như v1 (`parameterValues`).
  - Thanh parameter: tên, ô giá trị theo kiểu (text / number nhận khi Enter hoặc rời ô, date / list khi chọn), menu Edit,
    Set Value as Default (chỉ khi khác default), Delete (hỏi bằng câu của v1, xoá placeholder khỏi SQL). Đổi giá trị thì
    chạy lại. Add Param chèn ` {{ untitled_param_N }}` tại con trỏ.
  - Modal Config Parameter (react-hook-form + zod): tên chỉ gồm chữ, số, `_` vì server chỉ thay các tên đó (v1 chỉ cấm
    khoảng trắng, nên `{{a-b}}` không bao giờ có giá trị), không trùng; Number phải là số; List là các giá trị mỗi dòng,
    default nằm trong list (để trống thì lấy giá trị đầu như v1). Đổi tên thì thay mọi `{{ cũ }}` trong SQL; default
    đổi thì chạy lại.
  - `QueryParameter` có thêm `list`, `parameterFromJson` đọc nó.
- **Actions**: Download CSV / Excel (`query/csv|xlsx`, mọi dòng của lần chạy cuối, với giá trị parameter lúc đó), file
  `query_result.csv|xlsx`, khoá tới khi đã chạy. Create Table và Add Chart To Dashboard làm ở DW12, Save ở DW11.
- **Chèn từ cây**: click bảng chèn `db.table`, click cột chèn `table.column` như v1 (backtick khi cần), tại con trỏ.
- **URL**: `?database&table` mở `select * from db.table`, không chạy, cây mở database đó. `?mode=update` lấy query của
  view từ schema và chạy luôn như v1; nút Update Table làm ở DW12. `?adhoc=` mở editor rỗng tới DW11. Editor mount theo
  nguồn của URL, đổi nguồn thì bắt đầu lại.
- **Layout**: chia dọc, editor 45% (kéo được) trên kết quả. Dưới 768px khung này cao ít nhất 85vh để editor có chỗ (trang
  cuộn dưới cây). Chưa hỏi khi rời trang: làm cùng Save ở DW11.
- **Test**: `QueryEditorPage.test` thay editor bằng textarea có `handleRef` (chèn vào cuối text).
- Đã kiểm bằng Playwright trên `pnpm dev` (1440px và 375px) với `dw0_probe`: Execute `products`, parameter `{{min_qty}}`
  đổi giá trị thì chạy lại với `'1'`, gợi ý sau `dw0_probe.` ra `big_qty`, `products`, Ctrl+Enter chỉ chạy dòng đang bôi
  đen, `LIMIT 3` gửi `-1/-1` và hiện "3 rows", tải CSV, lỗi bảng không tồn tại hiện message (một request), click bảng trên
  cây chèn `dw0_probe.products`, `?mode=update` của `big_qty` nạp query và chạy. Không lỗi console ngoài 500 của query lỗi
  cố ý.

## Quyết định ở DW11 (2026-11-02)

- **Analysis là các tab** (`query-editor/analysis`): widget đầu là query (bảng `raw_query_setting`), các widget sau là chart
  dựng trên query. Mỗi tab giữ SQL, định nghĩa parameter, lần chạy cuối và bản đã lưu (`AnalysisTab`, reducer
  `tabsReducer`); chọn tab thì editor đổi sang SQL của tab đó như v1, giá trị đang chọn trên thanh parameter thì bắt đầu lại.
  Query mới cũng là một analysis một tab, chưa lưu. Tab query không xoá được.
- **SQL của tab nằm trong widget** đúng chỗ v1 để: `sql_views[0]` (view mà chart đọc), `options.options.raw_query`,
  `query_parameter`, `setting.parameters` (giá trị dạng SQL) và `setting.sql` của widget query (`withQuery`). View và
  `sql` bỏ `;` cuối vì server đặt chúng trong SQL của nó; `raw_query` giữ nguyên text. Đọc lại bỏ `" \n"` v1 thêm vào cuối.
  v1 mở được analysis do v2 lưu, kể cả tab chart (đã thử trên `:5050`).
- **Mở `?adhoc=`**: dashboard, password và quyền như M5a (`useDashboardAccess`), breadcrumb My Data › folder › tên trong
  header. Query chạy ngay khi mở như v1; tab chart hiện chart với SQL đã lưu. Không có quyền sửa thì editor chỉ đọc, không
  có Save, Add Chart, Add Param, sửa / xoá chart; vẫn Execute và đổi giá trị parameter được. Download theo quyền download.
- **Tab chart**: chart hiện bằng preview của ChartBuilder (`usePreview`, `PreviewView`) trong `DashboardControlsProvider`
  của analysis (query mới dùng một analysis rỗng id -1; server nhận `dashboard_id` âm). Execute trên tab chart chạy lại
  chart với SQL đang gõ và giá trị đang chọn. Download chỉ có ở tab query (dữ liệu của query); v1 tải bảng của chart.
- **ChartBuilder ngoài dashboard**: `ChartBuilderHost` nhận `editor: ChartSaver` (chỉ `createWidget`, `updateWidget`), và
  request `addChart` mang `adhoc` (view mới `view_xxxxxxxxxx` trên SQL của tab và giá trị parameter để đọc cột). Trước khi
  mở builder, bảng ad hoc được tải (`adhocTableQueryOptions`); query không tạo được bảng thì báo lỗi, không mở builder
  trên các database như khi sửa chart cũ. Analysis đã lưu thì thêm / sửa / xoá chart ghi lên server ngay như v1, kèm SQL
  của tab; query chưa lưu giữ chart trong state với id âm.
- **Save** (nút hoặc Ctrl/Cmd+S): analysis đã lưu thì ghi từng tab có thay đổi vào widget của nó (v1 auto-save mỗi 5s và
  luôn ghi widget 0), nút hiện `Save*` khi có thay đổi. Query mới: "Save Analysis" mở một dialog gộp chọn folder và tên
  (v1 hai bước), `POST dashboards/create` với `directory_type: queries` và mọi tab, server cấp id widget theo thứ tự; xong
  thì mở chính analysis đó (`?adhoc=`, v1 về My Data). Actions › Create Analysis là Save As, mở bản mới.
- **Hỏi khi rời trang** khi có tab thay đổi chưa lưu (`useUnsavedGuard`, câu của v1); query mới tính là thay đổi khi text
  khác lúc mở. Lưu hay tạo bản mới thì cho qua.
- `DashboardService.createQuery`, `parameterToJson`, `parameterDefinitionsOf` (core), `useFolderPicker` không bắt buộc
  `excludeId`, `PageHeader` có `trail`. `CodeEditor` thêm `readOnly`, `onSave`; phần giữ text của Monaco tách ra
  `useSyncedValue`.
- Đã kiểm bằng Playwright trên `pnpm dev` (1440px và 375px): mở analysis v1 "DW0 Analysis", query mới → Add Chart (Pie,
  chọn field bằng "click here") → Save Analysis → mở lại có tab chart; sửa SQL tab chart, Ctrl+Enter, Ctrl+S ghi đúng một
  `PUT …/widgets/{id}/edit`; reload thấy SQL mới; hỏi khi rời trang; Edit chart qua builder; Save As; Delete chart. Không
  lỗi console ngoài cảnh báo deprecated của antd (`List`, `maskClosable`) đã có ở code cũ.

## Quyết định ở DW12 (2026-11-02)

- **Create Table** (Actions, ẩn khi chỉ đọc hoặc đang sửa view): dialog database (mặc định database của URL), tên (luật và
  "Will be created as" của DW7, tên trùng với bảng đã tải của database bị từ chối trước khi gửi), loại View / Materialized
  (`materialized` server trả 501 trên MySQL, hiện message). Giá trị parameter đặt thẳng vào SQL dưới dạng literal
  (`inlineParameters`, không escape `\` / `$` như khi server thay), bỏ `;` cuối. Tạo xong làm mới database trên cây và ở lại
  editor (v1 sang trang Schema, bỏ query đang viết).
- **Update Table** (`?mode=update`): nút Save thành "Update Table", Ctrl/Cmd+S cũng vậy, hỏi xác nhận rồi gọi
  `updateViewQuery` của CB8, nên measure và calculated column của view được tạo lại trên query mới (báo những cái không còn
  chạy). Thay parameter như Create Table (v1 không thay). Xong thì sang trang Schema của view như v1. Mode này không có
  Add Chart, Save Analysis, Create Table. `UpdateTableQueryDialog` của builder giữ nguyên cho sửa nhanh.
- **Add Chart To Dashboard: bỏ**, không port (quyết định 2026-11-02).
- Đã kiểm bằng Playwright trên `pnpm dev`: Create Table với parameter `O'Brien tea` gửi `'O''Brien tea'`, tên `products` bị
  từ chối, `DW12 Obrien` thành `dw12_obrien`; mở `?mode=update` của nó, thêm điều kiện, Ctrl+S, xác nhận, sang Schema.

## Metrics (mới ở v2, 2026-12-16)

Trang Metrics không có ở v1: đây là phần 3a của semantic layer. Thiết kế ở
[`2026-12-15-semantic-layer-metrics-page-design.md`](../../docs/superpowers/specs/2026-12-15-semantic-layer-metrics-page-design.md).
Chart builder chọn metric (phần 3b) chưa làm.

- **Code**: API ở `core/semantic`, trang ở `features/data-warehouse/metrics`: `list/`, `detail/`, `form/`, `preview/` (khung
  xem trước cạnh form), `value/` (giá trị của tháng trọn gần nhất, dùng chung cho danh sách và chi tiết).
- **Routes**: `/data-warehouse/metrics`, `/metrics/new`, `/metrics/:id`, `/metrics/:id/edit`. `:id` chỉ nhận số nguyên dương.

| Việc | API |
|---|---|
| Danh sách, số trên tab | `GET semantic/metrics?status&keyword&from&size&sort` (`sort=widget_count` ở tab Draft) |
| Chi tiết, các bản | `GET semantic/metrics/{id}` → `{ metric, versions }`, bản cũ nhất đứng đầu |
| Tạo, sửa, xoá | `POST semantic/metrics`, `PUT` / `DELETE semantic/metrics/{id}` (`?force=true` khi đang có nơi dùng) |
| Duyệt, huỷ bản chờ | `POST semantic/metrics/certify { ids }` (cả lô hoặc không gì cả), `POST semantic/metrics/{id}/discard_pending` |
| Quét lại | `POST semantic/metrics/scan` |
| Nơi đang dùng | `GET semantic/metrics/{id}/usage` (widget), `GET semantic/metrics/{id}/ratios` (tỷ lệ) |
| Kiểm công thức | `POST semantic/measures/parse { db_name, tbl_name, expression }` |
| Giá trị | `POST semantic/query` (metric đã lưu), `POST semantic/preview` (định nghĩa chưa lưu hoặc bản chờ) |

- **Quyền**: ai đăng nhập cũng xem được. Tạo, sửa, duyệt, quét, xoá và preview chỉ cho role `11` (`Roles.ADMIN` ở server).
  Client hỏi ở một chỗ duy nhất: `useIsOrgAdmin` (ẩn nút) và `AdminOnly` (chặn trang form). Role này đọc từ `caas.user_roles`
  join `caas.role`; chủ tổ chức không tự có, nên thiếu dòng ở một trong hai bảng thì kể cả `root` cũng bị 403.
- **Bản chờ** (sửa công thức của metric đã duyệt) chưa có hiệu lực, chỉ admin thấy: khối so sánh ở trang chi tiết, dòng trong
  lịch sử và nhãn "Pending changes" ở danh sách.
- **Hai con số widget, không bao giờ cộng lại**: "widgets with the same formula" (`evidence.widget_count`, do scan đếm, các
  widget này tự tính và không bị ảnh hưởng khi sửa metric) và "Linked widgets" (`usage`, sẽ hỏng khi xoá metric). Trước phần
  3b thì số thứ hai luôn là 0.
- **Filter của metric**: server AND mọi phần tử ở cấp ngoài cùng, còn trình sửa filter của RLS đọc danh sách ngoài cùng là các
  nhóm OR. Luôn đổi qua `filterGroupsOfMetric` / `metricFiltersOf` (`metricFilters.utils.ts`), không đưa thẳng.
- **Giá trị "tháng gần nhất"** là tháng trọn trước tháng hiện tại theo giờ trình duyệt. Metric không có time field (nhiều metric
  do scan tạo) hiện `—` kèm lý do.
- **Không dùng `time_grain: month`**: engine đặt sai nhãn tháng trên MySQL (`0043-Dec` cho 2014-01) và chia sai tháng trên
  PostgreSQL / Redshift. Biểu đồ 6 tháng gọi preview mỗi tháng một lần và tự đặt nhãn.
- **Đã kiểm** trong trình duyệt (1024px và 375px) với server mới trên bản sao dữ liệu MySQL: quét lại, duyệt nhiều nháp, tạo
  metric (công thức sai tên cột bị chặn, preview 6 tháng khớp tổng tính bằng SQL), sửa metric đã duyệt (so sánh hai bản, chỉ sửa
  mô tả thì không sinh bản chờ), huỷ bản chờ, xoá, tab Broken.
- **Chưa kiểm trên server thật**: thêm chỉ tiêu, cảnh báo mất điều kiện khi sửa filter phức tạp, đăng nhập bằng người không phải
  admin, nguồn dữ liệu khác MySQL. Ba việc đầu mới có unit test.

## Giao diện v1 cho cả app (2026-12-21)

Spec: [`2026-12-16-v1-look-app-wide-design.md`](../../docs/superpowers/specs/2026-12-16-v1-look-app-wide-design.md). Mọi trang
sau đăng nhập mặc định theo v1 (accent `#597fff`, nền `#f2f2f7`, bảng, nhóm tab, đầu trang `PageHeader`, menu trái
`SideNav`). Riêng trong menu Data Warehouse:

- **Hộp xác nhận**: `useConfirm()` (`shared/dialogs`) thay mọi `modal.confirm`, kể cả `useUnsavedGuard` và Discard của
  Relationship. Giữ chữ và nhãn nút ("Delete", "Leave" / "Stay"), nút đồng ý màu accent, không đỏ. Một câu hỏi mới thay câu
  đang mở và coi câu cũ là từ chối. `modal.warning` (Update Table From Query) và `modal.error` của operator để nguyên.
- **Thông báo**: `useToast()` (`success`, `error`, `info`) thay `message.success / error / info`. Export giữ
  `message.loading`.
- **Dialog**: sáu dialog nhỏ (Create Database, Create Table, Create Table From Query, Config Parameter, Save Analysis,
  Rename ETL) dùng `CustomDialog`; tám dialog của Data Cook (Join, Manage Fields, Add / Edit Field, Edit Field, SQL Query,
  Save ETL, Save to Data Warehouse, Force Run) dùng `HeaderDialog` nền xám. Giữ chiều rộng, ô được focus và cách đóng; test
  bấm ra ngoài / Esc giữ dữ liệu ở Join, Manage Fields, SQL Query, Save ETL.
- **Chưa làm** (mục "Không làm" của spec): khớp từng pixel từng màn (ô soạn SQL, thanh tham số, dòng của cây database, lề
  trang, ô tìm kiếm đầu trang); hộp xác nhận, thông báo, dialog của My Data, Share, Data Ingestion, Settings, chart builder;
  thay loading / lỗi / rỗng bằng bản v1; sửa dark mode đã hỏng sẵn (chữ trắng trên nền trắng ở cây Schema).
- **Dark mode**: dialog theo dark mode của app; hộp xác nhận luôn sáng (`app-theme--light`), như v1 và như dashboard trước đây.

## Các bước

| Bước | Phạm vi | Trạng thái |
|---|---|---|
| DW0 | **Spike và payload thật** trên docker local (warehouse MySQL): `databases/my_data`, `trash`, `remove` / `restore` có chạy không; tạo database, tạo bảng, PUT schema (đổi type, thêm cột, default value), `from_query` view và materialized; share database (ba endpoint); `policies/list`, `PUT policies` với user attribute và condition; `chart/query` với `raw_query_setting` + parameters (text, number, date, list) và `limit`; tạo analysis bằng v1 rồi lưu JSON; `relationships/global`. Có cần `DI-SERVICE-KEY` / `admin_secret_key` không. Lưu fixture | Xong (không có trash, RLS không chạy trên MySQL, xem DW0) |
| DW1 | **Core.** `DatabaseService`, `TableService`, `DatabaseShareService`, `RlsPolicyService`, mở rộng `TableSchema` / cột (giữ `json` gốc), raw query request và parameters thuần. Test round-trip với fixture DW0 | Xong (xem DW1) |
| DW2 | **Khung.** Routes `/data-warehouse/*` ở path của v1 (kể cả redirect `/data-management/*`), layout có header icon + tên, `/data-warehouse/databases/trash` chuyển về `all` (không có trash, DW0), page lazy load | Xong (xem DW2) |
| DW3 | **Cây database dùng chung.** Short info + tải khi mở, search, refresh, tạo database, slot action cho bảng / cột, kéo bảng, Storybook | Xong (xem DW3) |
| DW4 | **Databases.** Listing (search, sort, phân trang ở client, Owner trống khi server không trả), click dòng → Schema, Delete (xoá hẳn, hỏi xác nhận), trạng thái rỗng / lỗi | Xong (xem DW4) |
| DW5 | **Share database.** `ShareModal` nhận adapter, không có link / password, chỉ gửi thay đổi thật như M7b | Xong (xem DW5) |
| DW6 | **Schema đọc.** Chọn database / bảng theo URL, view database (danh sách bảng), tab Table Schema (search cột), Table Data (preview phân trang, sort), poll bảng `Processing`, Action menu (Query table, Update schema by query → Query Editor, Delete table, Delete database) | Xong (xem DW6) |
| DW7 | **Schema sửa.** Create table (modal tên + form cột), Edit schema (nullable, type có xác nhận, description, default value theo kiểu, thêm cột), Measure và Calculated Field (danh sách + `FormulaFieldDialog` của CB8), menu bảng / cột trên cây | Xong (xem DW7) |
| DW8 | **RLS.** Danh sách policy, form user / user attribute / operator, View All / View Nothing / Custom (trình sửa condition của CB4), Save / Cancel, preview làm mới sau khi lưu | Xong (xem DW8) |
| DW9 | **Relationship global.** Tách `shared/relationship`, adapter cho dashboard (không đổi hành vi M7c) và global; thả bảng từ cây, xoá bảng, Save / Discard, hỏi khi rời trang | Xong (xem DW9) |
| DW10 | **Query Editor: editor và chạy.** `shared/code-editor` với SQL, autocomplete bảng / cột / hàm, Run (cả đoạn / phần bôi đen, Ctrl+Enter), bảng kết quả phân trang, `limit`, parameters (thanh param, modal thêm / sửa, chạy lại khi đổi), chèn từ cây, Download CSV / Excel, mode query mới với `?database&table` | Xong (xem DW10) |
| DW11 | **Analysis đã lưu.** Mở `?adhoc=` (quyền, password, breadcrumb), Save / Save As (folder + tên), tab chart bằng ChartBuilder (host cho analysis và cho query chưa lưu), sửa / xoá tab, hỏi khi rời trang | Xong (xem DW11) |
| DW12 | **Bảng từ query và phần còn lại.** Create Table (view / materialized), mode `update` (Update Table, Ctrl+S) thay `UpdateTableQueryDialog` khi cần sửa dài, Add Chart To Dashboard nếu giữ | Xong, Add Chart To Dashboard bỏ (xem DW12) |

Thứ tự: DW0 → DW1 → DW2 → DW3, rồi ba nhánh song song theo thư mục: **Databases + Share** (DW4, DW5), **Schema** (DW6 →
DW7 → DW8), **Relationship** (DW9). Query Editor (DW10 → DW11 → DW12) đi sau DW6 vì Action menu của Schema mở nó, và DW11
cần ChartBuilder tách host. Mỗi bước kiểm bằng Playwright trên `pnpm dev` với backend docker, so screenshot với v1 như các
phase trước.
