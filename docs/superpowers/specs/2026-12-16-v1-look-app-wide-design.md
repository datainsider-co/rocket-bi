# web-v2: đưa giao diện v1 thành mặc định của cả app

Ngày: 2026-12-16 · Trạng thái: đã duyệt

Tiếp nối `web-v2/docs/DASHBOARD_STYLE.md` (tháng 11, chỉ làm trang dashboard và chart builder).

## Bối cảnh và lý do

Dashboard, chart builder và các dialog của chúng đã khớp v1. Các trang khác viết trước đợt đó nên chỉ hưởng phần bo góc,
màu viền, màu chữ; còn lại là mặc định của antd. Người dùng thấy hai kiểu giao diện trong một app: thanh menu trên màu
`#597fff` nhưng nút ngay dưới màu `#0066ff`, dialog ở dashboard một kiểu, ở Data Warehouse kiểu khác.

Mục đích (cách hiểu của người viết, đã nêu và không bị sửa): người dùng v1 chuyển sang không thấy lạ, và cả app trông như
một.

## Mục tiêu

1. Giao diện v1 là **mặc định** ở mọi trang sau đăng nhập; trang viết sau này tự đúng mà không phải làm gì thêm.
2. Trong menu Data Warehouse (Databases, Schema, Query Analysis, Relationship, Metrics, Data Cook): dialog, hộp xác nhận
   và thông báo cũng theo v1.

Mức khớp đã chốt là **đồng bộ phần chung**, không phải khớp từng pixel.

## Không làm

- Đo và chỉnh từng màn cho khớp từng pixel. Những chỗ lệch riêng vẫn để: màu và nền của ô soạn SQL, thanh tham số, chiều
  cao dòng của cây database, lề trang (v1 16px trái / 32px phải, v2 24px đều), ô tìm kiếm ở đầu trang (v1 không viền).
- Thay hộp xác nhận, thông báo và khung dialog ở My Data, Share, Data Ingestion, Settings, chart builder. Các chỗ này chỉ
  đổi theo mặc định mới.
- Thay vòng quay tải, màn hình lỗi và màn hình rỗng bằng bản v1 đã có ở `shared/status`.
- Sửa dark mode. Nó đang hỏng sẵn: ở Schema, tên database và tên bảng là chữ trắng trên nền trắng (đã bật thử ngày
  2026-12-16), vì khoảng 20 file trong Data Warehouse, Data Cook và `shared` ghi cứng nền trắng hoặc chữ đen. Việc này
  chỉ không được làm nó tệ hơn (xem Ràng buộc).
- Đổi gì trong `web/` (v1) hoặc server.

## Điều phải tránh

- Dashboard, chart builder hoặc Login đổi hình sau việc này, ngoài các ngoại lệ liệt kê ở mục Kiểm tra.
- Bỏ mất những chỗ v2 làm tốt hơn v1: cột Type và Columns, sort, chữ gợi ý, nhãn nút nói rõ việc ("Delete" thay vì "Yes").
- Đổi hành vi: một dialog trước đây không đóng khi bấm ra ngoài hoặc bấm Esc mà nay đóng thì người dùng mất dữ liệu đang
  gõ.
- Hai bản của cùng một kiểu. Làm xong, mỗi thứ (khung dialog, hộp xác nhận, menu trái, style bảng) chỉ có một chỗ.

## Ràng buộc

- Theo `web-v2/AGENTS.md` và skill `react-clean-code`; test nằm cạnh code. `shared/` và `app/` không import từ
  `features/`.
- Công tắc **Dark mode** trong menu Settings đang có thật. Những thứ việc này đổi (menu xổ xuống, dialog, bảng, nhóm tab,
  menu trái, đầu trang, hộp xác nhận, thông báo) phải đọc được khi bật nó. Chỗ đang khó đọc sẵn thì để nguyên.
- Dashboard đặt theme riêng (accent, biến CSS) lên trên mặc định và phải tiếp tục thắng mặc định, kể cả popup của nó.
- CSS chỉnh antd nằm trong `@layer components` như hiện nay: thắng antd, thua class Tailwind và CSS riêng của feature.
- Làm trên nhánh mới tách từ `feat/haonn/semantic-metrics-web`, vì việc này sửa cả các trang Metrics chưa merge.
- Commit không có `Co-Authored-By`.

## Các cách đã cân nhắc

| Cách | Được | Mất | Kết luận |
|---|---|---|---|
| **1. Đổi mặc định của cả app** | Cả app thống nhất; trang mới tự đúng; một bản style duy nhất | My Data, Data Ingestion, Settings đổi theo nên phải chụp kiểm cả các trang đó và dashboard | **Đã chọn (2026-12-16)** |
| 2. Bọc riêng menu Data Warehouse trong một khung mang style v1, như chart builder | Ít rủi ro, chỉ kiểm các màn trong menu | Sang My Data thấy màu và nút đổi khác; sau này phải bọc thêm từng trang | Loại |
| 3. Chỉnh CSS từng màn | Không đụng phần chung | Lặp một kiểu ở hàng chục chỗ | Loại |

## Thiết kế

### 1. Màu và control mặc định

Phần đang nằm trong `features/dashboard/theme` (`dashboardAntdTheme.ts`, `dashboardAntd.css`) chuyển thành mặc định ở
`app/theme`. Dashboard chỉ giữ phần thật sự theo theme: accent và giá trị biến CSS của từng theme.

| Thứ | Mặc định mới |
|---|---|
| Màu nhấn (`colorPrimary`, `--color-brand`) | `#597fff`, hover `#3463ff` |
| Nền trang | `#f2f2f7` |
| Nút, input, select, dropdown, popover, tooltip, tabs, slider, switch, khung modal | Đúng như dashboard theme `light_default` hiện nay |
| Bảng (antd `Table`) | Đúng như bảng ở My Data hiện nay: dòng 48px, lề ngang 12px, header `#fafafb` chữ `#5f6368`, không vạch chia cột, cột đang sort không tô nền, hover `#f9faff`. Áp cho cả bảng `size="middle"`. Bảng `size="small"` (kết quả query, Manage Fields, chỉ tiêu và lịch sử của metric) giữ chiều cao dòng hiện tại, chỉ đổi màu, để không mất số dòng nhìn thấy |
| Nhóm tab dạng ô (antd `Segmented`) | Cao 34px, nền `#f2f2f7` không lề trong, chữ `#5f6368`; ô đang chọn nền `#597fff` chữ trắng; lề ngang mỗi ô 20px. Dùng ở tab của bảng trong Schema. Tab của Query Analysis là bản `small`: giữ cỡ hiện tại, chỉ đổi màu |
| Nút chữ (`type="text"`) | 14px, weight 400, chữ `#5f6368`, hover nền `#f9faff` |

- Biến CSS của v1 mà các style trên dùng (`--accent`, `--text-color`, `--menu-background-color`, …) có giá trị sáng ở gốc
  trang; `.dashboard-theme` ghi đè như hiện nay. Dark mode có bộ giá trị riêng cho các biến đó.
- Theme riêng của bảng My Data (`DirectoryTableTheme`) gộp vào mặc định rồi bỏ.

**Login, quên mật khẩu** giữ nguyên hình hiện tại, kể cả `#0066ff` (v1 cũng dùng màu này ở đó): `AuthLayout` mang theme
riêng, không thừa hưởng mặc định mới. Hai chỗ khác giữ `#0066ff`: tab của dialog Add Text (v1 cũng vậy) và màu hàm trong
ô soạn code.

### 2. Đầu trang và menu trái

**Đầu trang**: `shared/layout/PageHeader` là bản duy nhất; trang My Data (`ListingHeader`) chuyển sang dùng nó, giữ
tiêu đề là link về gốc và breadcrumb.

- Tiêu đề 24px, weight 500, letter-spacing .2px; icon 24px màu `#5f6368`, cách chữ 16px.
- Đường kẻ dưới dày 0.5px màu chữ, opacity .2, cách trên 8px, cách nội dung 16px.
- Nút phụ ở đầu trang và đầu panel thành nút chữ có icon, không viền: Refresh, New table, Edit, Action, Add Measure, Add
  Calculated Field, Edit RLS, Rescan, Login Methods, Update Schema và tương tự. Nút chính (primary), nút xoá (danger) và
  nút nằm trong form, trong dialog hay trong vùng kết quả giữ nguyên loại hiện tại.

**Menu trái**: một component trong `shared/layout` thay bốn bản đang gần như giống nhau (My Data, Data Cook, Data
Ingestion, Settings).

- Rộng 210px, cách nội dung 16px. Mỗi mục cao 33px, bo 8px, lề `8px 16px`, icon 16px cách chữ 8px, chữ 14px
  letter-spacing .6px, các mục cách nhau 8px.
- Mục đang chọn nền `#597fff`, chữ trắng weight 500. Hover nền `rgba(89,127,255,.05)`.
- Nút New và New ETL: nền trắng, bo 16.5px, cao 33px, bóng `0 2px 4px rgba(0,0,0,.1)`, chữ `#5f6368` weight 500; hover
  nền `#f9faff` viền `#d6d6d6`. Cách mục đầu 16px.
- Trên màn hẹp giữ đúng hành vi thu gọn của v2 hiện nay.

### 3. Dialog trong menu Data Warehouse

Hai khung dialog của dashboard (`CustomDialog`, `HeaderDialog`) chuyển sang `shared/`, dashboard dùng lại từ đó. Mỗi
dialog theo đúng khung v1 đã dùng:

| Khung | Dialog |
|---|---|
| **Hai nút chia đôi phía dưới**, không có X, ô nhập xám 42px | Create Database, Create Table, Create Table From Query, Config Parameter, Save Analysis, Rename ETL |
| **Nút trên tiêu đề** (Cancel và nút chính ở góc phải), nền xám, nội dung trong khối trắng lề 24px bo 4px | Join, Manage Fields, Add / Edit Field (biểu thức), Edit Field (tên), SQL Query, Save ETL, Save to Data Warehouse, Force Run |
| **Khung mặc định mới**, không đổi bố cục (v1 không có dialog tương ứng hoặc chỉ để xem) | Log của lần chạy ETL, chọn bảng từ Data Warehouse, điều kiện RLS, Delete metric |

- Giữ chiều rộng, câu chữ, kiểm tra lỗi, ô được focus khi mở, và cách đóng (bấm ngoài, Esc) của từng dialog như hiện nay.
  Khung dùng chung phải nhận các tuỳ chọn đó.
- Trong khung thứ nhất, mọi loại ô nhập đều xám 42px: Input, Select, InputNumber, DatePicker.
- Delete metric giữ nút đỏ.
- Dialog công thức (Measure, Calculated Field) và Share thuộc feature khác: chỉ nhận mặc định mới.

### 4. Hộp xác nhận

`ConfirmDialogView` và `useConfirm()` của dashboard chuyển sang `shared/`, một provider duy nhất ở gốc app; dashboard bỏ
provider riêng. Hộp xác nhận luôn sáng với accent `#597fff`, kể cả khi mở từ dashboard theme khác (v1 cũng vậy), và nằm
trên mọi dialog đang mở.

Thay `modal.confirm` ở: `features/data-warehouse` (9 file), `features/data-cook` (5 file),
`shared/routing/useUnsavedGuard.ts` và `shared/relationship/useRelationshipEditActions.ts`. Hai file `shared` này cũng
phục vụ dialog Relationship của dashboard, nên chỗ đó đổi theo.

- Giữ tiêu đề, nội dung và nhãn nút đang có; nhãn huỷ mặc định là "Cancel" (dashboard vẫn "No" / "Yes").
- Nút đồng ý màu accent, không đỏ, như v1 và như dashboard.
- Trong lúc xử lý, nút quay và hộp không đóng được; xử lý xong mới đóng.

### 5. Thông báo

Trong `features/data-warehouse`, `features/data-cook` và `shared/relationship`: `message.success / error / info` đổi sang
`useToast()` (thẻ trắng góc dưới phải). Thêm loại `info` cho `useToast`: cùng thẻ, tiêu đề "Info" màu accent.

`message.loading` khi xuất file giữ nguyên: nó báo việc đang chạy, v1 không có thẻ tương ứng.

## Kiểm tra

Chạy với backend chính (cổng 8080). Backend demo của Metrics (18080) không tải được ETL và Data Ingestion; chỉ dùng nó khi
cần dữ liệu Metrics.

**Chụp trước khi sửa** rồi chụp lại sau mỗi phần, 1440×900:

| Nhóm | Phải đạt |
|---|---|
| Dashboard theme `light_default` và một theme khác accent (Anzac): xem, sửa, menu, dialog Rename, hộp xác nhận xoá widget; chart builder cả hai tab; Login, quên mật khẩu | Không đổi so với ảnh chụp trước, trừ các ngoại lệ bên dưới |
| Databases, Schema (database, bảng, từng tab, chế độ sửa, RLS), Query Analysis (có kết quả), Relationship, Data Cook (danh sách, trình sửa ETL, lịch sử), 18 dialog ở mục 3, một hộp xác nhận, một thông báo | Khớp v1 ở những điểm ghi trong mục 1 đến 5 |
| Metrics (danh sách, chi tiết, form), My Data, Data Ingestion, Settings | Cùng phong cách, không vỡ bố cục |
| Dark mode: My Data, Schema, một dialog, một menu, một hộp xác nhận, một thông báo | Phần được đổi đọc được; phần còn lại không tệ hơn ảnh chụp trước |
| Mobile 375px: Databases, Schema, Data Cook, một dialog | Không vỡ bố cục, không mất nút |

Được phép khác ảnh chụp trước ở dashboard và chart builder:

- Ba chỗ trong chart builder còn sót `#0066ff` đổi sang `#597fff`: viền theme KPI đang chọn, viền icon KPI đang chọn, hàm
  đang chọn trong dialog công thức.
- Menu xổ xuống của thanh menu trên cùng (nằm ngoài theme của dashboard) theo mặc định mới.
- Hộp xác nhận và thông báo lỗi trong dialog Relationship của dashboard theo kiểu mới (mục 4 và 5).

**Trong code:**

- `pnpm typecheck`, `pnpm lint`, `pnpm test:run`, `pnpm build` đều qua.
- Không còn `modal.confirm` và `message.success / error / info` trong các thư mục ở mục 4 và 5.
- `#0066ff` chỉ còn ở ba ngoại lệ nêu trong mục 1 (Login, tab Add Text, màu hàm trong ô soạn code).
- Component chung có test và story: menu trái, đầu trang, hai khung dialog, hộp xác nhận, thông báo `info`.

Cập nhật `web-v2/docs/DASHBOARD_STYLE.md` (phần nào đã thành mặc định chung), `web-v2/AGENTS.md` (mục Styling) và
`web-v2/docs/DATA_WAREHOUSE.md`.

## Để người làm quyết định

- Thứ tự làm và cách chia commit, miễn mỗi bước app vẫn chạy được.
- Tên và vị trí cụ thể của component trong `shared/`, `app/`.
- Cách đặt bộ biến cho dark mode.
- Có giữ `DialogScope` của dashboard hay không. Không bắt buộc bỏ; chỉ cần dashboard không đổi hình.
- Công cụ chụp và so ảnh (repo chưa có sẵn).
