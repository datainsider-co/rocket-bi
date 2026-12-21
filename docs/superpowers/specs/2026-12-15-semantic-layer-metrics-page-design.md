# Semantic layer — Phần 3a: trang Metrics (web-v2)

Ngày: 2026-12-15 · Trạng thái: chờ duyệt

Spec gốc: `docs/superpowers/specs/2026-12-14-semantic-layer-design.md`. Phần 1 (server lõi) và Phần 2 (scan) đã merge
(PR #132). Phần 3 của spec gồm hai việc độc lập; tài liệu này chỉ thiết kế việc thứ nhất, **trang Metrics**. Việc thứ
hai, **chart builder chọn metric** (Phần 3b), thiết kế sau.

## Bối cảnh và lý do

Scan đã sinh metric **nháp** từ widget và measure đang có, nhưng chưa có giao diện để ai xem, sửa hay duyệt chúng. Trang
Metrics là nơi admin biến đống nháp thành **danh mục chính thức đáng tin**, dùng chung cho dashboard và chatbot sau này;
người dùng khác vào xem danh mục. Làm trang này trước Phần 3b vì chart builder chỉ hữu ích khi đã có metric được duyệt,
và metric chỉ duyệt được qua trang này.

## Mục tiêu

- Trang Metrics trong khu Data Warehouse: danh sách theo trạng thái, tìm kiếm, duyệt hàng loạt, quét lại.
- Form tạo/sửa metric: **gõ công thức** (`amount - discount`) có kiểm tra, điều kiện lọc bằng bộ điều kiện sẵn có,
  xem trước giá trị trước khi lưu.
- Trang chi tiết: định nghĩa, chỉ tiêu, nơi đang dùng, lịch sử phiên bản, duyệt / huỷ bản chờ.
- Xem số của bản chờ duyệt cạnh bản đang chạy.
- Chỉ admin thấy và dùng các thao tác ghi; mọi người đăng nhập xem được.

## Không làm (non-goals)

- Chart builder chọn metric (Phần 3b).
- Giao diện sửa metadata semantic của cột (`PUT /semantic/columns`) và sửa cardinality relationship
  (`PUT /semantic/relationships/cardinality`): server đã có API, UI để sau.
- Gợi ý mô tả / tên khác bằng LLM.
- Đánh giá "ổn / không ổn" so với chỉ tiêu.
- Bất cứ thay đổi nào ở web v1.

## Điều phải tránh (anti-goals)

- Hai bộ đọc công thức (web và server) hiểu một công thức khác nhau. Chỉ server đọc công thức.
- Một metric lỗi (hỏng, chạy truy vấn lỗi) làm hỏng cả trang danh sách.
- Người không phải admin thấy nút bấm rồi nhận lỗi 403.
- Xoá metric đang được dùng mà người xoá không thấy những gì sẽ hỏng.

## Ràng buộc

- web-v2: React, chỉ state gốc của React, theo `web-v2/AGENTS.md` và skill `react-clean-code` (utils thuần → hook →
  view → container, test cạnh code). Ánh xạ snake_case ↔ camelCase **từng trường** qua deneric, không ánh xạ toàn cục.
- Server: Scala 2.12, Finatra 20.5. Chỉ **thêm** API, không đổi request/response của API cũ.
- Quyền: server chặn API ghi bằng `requireAllRoles(Roles.ADMIN)` (role id `11`). Client dùng đúng điều kiện này.
- Định nghĩa metric theo mô hình Phần 1 (`server/.../semantic/domain/Metric.scala`): `SimpleDefinition(db, tbl,
  measure, aggregation, filters, timeField)` hoặc `RatioDefinition(numeratorId, denominatorId)`; filter chỉ gồm các loại
  Phần 1 cho phép, trên cột của bảng gốc; tỷ lệ chỉ của hai metric đơn.

## Các cách đã cân nhắc

Server hiện chỉ truy vấn metric **đã lưu, theo bản đang chạy** (`SemanticQueryRequest(metricIds, …)`), và chưa có API
đọc công thức dạng chữ. Vậy "xem trước" và "gõ công thức" cần quyết định chỗ làm.

| Cách | Được | Mất | Kết luận |
|---|---|---|---|
| **1. Thêm API nhỏ ở server; web-v2 chỉ gọi** | Một bộ đọc công thức duy nhất (`MeasureParser` sẵn có); đủ tính năng spec | Thêm ít việc Scala + test | **Chọn** |
| 2. Viết lại bộ đọc công thức bằng TypeScript, chỉ thêm API xem trước | Báo lỗi tức thì, không gọi mạng | Hai bộ đọc phải giữ giống nhau: đúng anti-goal "hai nguồn định nghĩa" | Loại |
| 3. Không đổi server | Ít việc nhất | Mất xem trước và mất kiểm tra công thức trước khi lưu, hai điều đã chốt | Loại |

Cách nhập công thức cũng đã cân nhắc: gõ chữ (chọn), ghép bằng giao diện (không gõ sai được nhưng tốn công, rườm rà với
công thức dài), chỉ sửa nháp không tạo mới (admin không thêm được metric dashboard chưa dùng).

## Thiết kế

### Chỗ đặt và quyền

- Route mới `/data-warehouse/metrics` (danh sách) và `/data-warehouse/metrics/:id` (chi tiết); tạo mới là
  `/data-warehouse/metrics/new`, sửa là `/data-warehouse/metrics/:id/edit`. Thêm mục **Metrics** vào menu Data Warehouse
  (`app/layout/header/header.utils.ts`), sau Relationship.
- Là admin ⇔ `roles` của người đăng nhập (đã có trong `UserInfo` của web-v2) chứa `11`. Người không phải admin: không
  thấy nút Quét lại, + Metric, Duyệt, Sửa, Xoá, Huỷ bản chờ, không thấy ô chọn; vào thẳng URL `new`/`edit` thì thấy trang
  "không có quyền".

### Danh sách

```
Metrics                        [Tìm tên / tên khác]   [Quét lại] [+ Metric]
[Nháp 24] [Chính thức 31] [Hỏng 2]
☑ Doanh thu   SUM(amount - discount) · bỏ đơn hủy   12 widget cùng công thức   1,2 tỷ (T11)
☑ Số đơn      COUNT(order_id)                         8 widget cùng công thức   4.310 (T11)
⚠ Biên LN     cột orders.cost không còn tồn tại        3 widget cùng công thức   —
                                          [Duyệt 2 đã chọn]
```

- Ba tab trạng thái, mỗi tab hiện tổng số (lấy `total` của `GET /semantic/metrics?status=…&size=1`). Tab mặc định:
  Nháp nếu có nháp, ngược lại Chính thức.
- Tìm theo tên / tên khác qua `keyword` của API. Phân trang theo trang, 20 dòng.
- **Sắp xếp**: tab Nháp xếp theo số widget dùng giảm dần; các tab khác theo tên. Server hiện chỉ xếp theo tên ⇒ thêm
  tham số `sort` (xem "Thay đổi server").
- Mỗi dòng: tên hiển thị (và mã `name` mờ), định nghĩa tóm tắt, số **widget cùng công thức**
  (`evidence.widget_count`, xem "Hai con số widget"), giá trị thử,
  nhãn "Có bản chờ duyệt" nếu `pending_version_id` có giá trị (chỉ admin thấy, như bản chờ ở trang chi tiết). Dòng hỏng có biểu tượng cảnh báo và `broken_reason`.
  Click dòng → trang chi tiết.
- **Định nghĩa tóm tắt** dựng ở client từ cây công thức: `AGG(công thức)` với `COUNT_DISTINCT` hiện `COUNT DISTINCT`;
  có filter thì thêm `· có N điều kiện lọc`; tỷ lệ hiện `Tên tử ÷ Tên mẫu`.
- **Giá trị thử**: tổng của **tháng trọn gần nhất** (tháng trước tháng hiện tại, theo giờ trình duyệt) trên cột thời gian
  của metric, qua `POST /semantic/query` (một metric, không dimension, `time_range` của tháng đó). Mỗi dòng tự tải riêng,
  có spinner riêng; lỗi, metric hỏng, hoặc metric không có cột thời gian (với metric đơn) → hiện `—`, rê chuột thấy lý
  do. Nhãn kỳ dạng `T11` cạnh số. Số định dạng theo `format` của metric.
- **Chọn và duyệt** (admin): ô chọn trên các dòng Nháp và các dòng có bản chờ duyệt; nút "Duyệt N đã chọn" gọi
  `POST /semantic/metrics/certify`. Server duyệt **cả lô hoặc không gì cả**; lỗi thì hiện thông báo của server (nêu metric
  nào và vì sao) và giữ nguyên lựa chọn.
- **Quét lại** (admin): gọi `POST /semantic/metrics/scan`, nút bị khoá và có spinner trong lúc chạy; xong thì hiện tóm
  tắt từ `ScanReport` ("Tạo 5 nháp, cập nhật bằng chứng 12, 1 metric hỏng, 1 hồi phục") và tải lại danh sách. Server báo
  "đang chạy" thì hiện thông báo đó.
- Trống: tab Nháp "Không có metric nào chờ duyệt"; chưa có metric nào và là admin: gợi ý bấm Quét lại hoặc + Metric.

### Hai con số widget

Server có hai con số khác nghĩa; trang hiện **cả hai, tách riêng, không bao giờ gộp**:

- **Widget cùng công thức** (`evidence.widget_count`, do scan đếm): widget đang tính cùng công thức bằng cột trực tiếp,
  **chưa liên kết** với metric; sửa hay xoá metric không ảnh hưởng chúng. Dùng ở danh sách (và để xếp tab Nháp) và ở
  đầu trang chi tiết, nhãn "N widget cùng công thức". Metric tạo tay không có số này (không hiện).
- **Widget liên kết** (`GET /semantic/metrics/:id/usage`): widget lưu tham chiếu tới metric, sẽ đổi theo khi sửa và hỏng
  khi xoá. Dùng ở tab "Nơi đang dùng" và hộp xác nhận xoá. Trước khi có Phần 3b con số này là 0; tab hiện "Chưa widget
  nào liên kết với metric này".

### Form tạo / sửa

Một trang (không phải modal), hai cột: bên trái là form, bên phải là khung **xem trước**.

Thứ tự trường:

1. **Tên hiển thị**; **mã** (`name`) tự sinh từ tên hiển thị (bỏ dấu, `snake_case`) khi tạo, sửa được trước khi lưu,
   phải khớp `^[a-z][a-z0-9_]{0,62}$`. Sau khi tạo thì mã chỉ đọc (API sửa không nhận `name`).
2. **Loại**: Đơn / Tỷ lệ.
3. Với **Đơn**:
   - **Bảng gốc**: chọn database rồi bảng.
   - **Hàm tổng hợp**: SUM, COUNT, COUNT DISTINCT, AVG, MIN, MAX.
   - **Công thức**: ô gõ chữ, ví dụ `amount - discount`, `price * quantity`. Tên cột là tên cột của bảng gốc, có thể
     bọc backtick. Gõ xong 300 ms thì gửi server đọc; lỗi hiện ngay dưới ô (nêu vị trí và lý do), cột không có trong
     bảng cũng là lỗi. Gợi ý tên cột của bảng gốc khi gõ.
   - **Điều kiện lọc**: dùng lại bộ điều kiện của chart builder (như màn RLS đang dùng lại,
     `data-warehouse/schema/rls/RlsFilterModalView.tsx`), giới hạn trong cột của bảng gốc và các loại điều kiện Phần 1
     cho phép.
   - **Cột thời gian**: chọn trong các cột ngày/giờ của bảng gốc; không bắt buộc, nhưng không có thì không có giá trị
     thử và không xem trước theo kỳ.
4. Với **Tỷ lệ**: chọn **tử** và **mẫu** trong các metric **đơn** đã có (mọi trạng thái trừ hỏng). *(Quyết định của
   người viết)* Không chặn, nhưng cảnh báo ngay dưới ô chọn khi: tử và mẫu khác bảng gốc ("chạy được trong danh mục và
   chatbot, chưa dùng được trong widget" — `MetricExpander` chỉ nhận tỷ lệ cùng bảng), hoặc một trong hai không có cột
   thời gian ("không có giá trị theo kỳ" — truy vấn có `time_range` sẽ lỗi).
5. **Định dạng**: Số / Tiền tệ (kèm mã tiền) / Phần trăm.
6. **Hướng**: Tăng là tốt / Giảm là tốt / Trung tính.
7. **Mô tả**, **tên khác** (nhập dạng thẻ).
8. **Chỉ tiêu**: bảng nhỏ thêm/xoá dòng `{kỳ: ngày/tuần/tháng/quý/năm, giá trị, từ ngày?, đến ngày?}`.

Lưu:

- Tạo: `POST /semantic/metrics` (`source = manual`) → sang trang chi tiết.
- Sửa: `PUT /semantic/metrics/:id` chỉ gửi trường đã đổi. Nếu đổi **định nghĩa** của metric đã duyệt, form báo trước
  "Thay đổi sẽ thành bản chờ duyệt; widget vẫn chạy theo bản hiện tại cho tới khi duyệt". Sửa tên hiển thị, mô tả, tên
  khác, chỉ tiêu, định dạng, hướng thì áp ngay.
- Lỗi kiểm tra của server hiện cạnh trường liên quan nếu nhận ra được, không thì ở đầu form.
- Rời trang khi có thay đổi chưa lưu → hỏi xác nhận.

**Khung xem trước** (bên phải):

- Chạy định nghĩa **đang nhập** (chưa lưu) qua API xem trước mới; tự chạy lại 500 ms sau lần sửa định nghĩa cuối, khi
  định nghĩa hợp lệ.
- Hiện giá trị của tháng trọn gần nhất và một biểu đồ cột nhỏ 6 tháng trọn gần nhất (nếu có cột thời gian; không có thì
  một con số trên toàn bộ dữ liệu).
  Biểu đồ gọi `/semantic/preview` **mỗi tháng một lần**, không gộp theo tháng ở server: engine đang đặt sai nhãn tháng trên
  MySQL và chia sai tháng trên PostgreSQL / Redshift (lỗi có từ trước, sửa riêng).
- Khi sửa metric **đã duyệt**: hai cột số cạnh nhau, "Đang chạy" (bản đã duyệt, `POST /semantic/query`) và "Sau khi sửa"
  (bản đang nhập), kèm chênh lệch phần trăm.

### Trang chi tiết

```
Doanh thu  (doanh_thu)   [Chính thức]               [Sửa] [Xoá]
Có bản chờ duyệt — sửa bởi an, 14/12                [Duyệt] [Huỷ bản chờ]
  Đang chạy:   SUM(amount - discount) · status ≠ cancelled   1,20 tỷ (T11)
  Bản chờ:     SUM(amount)            · status ≠ cancelled   1,31 tỷ (T11)

Định nghĩa · Chỉ tiêu · Nơi đang dùng (0) · Lịch sử phiên bản
```

- Đầu trang: tên, mã, trạng thái, số widget cùng công thức (nếu có), mô tả, tên khác, định dạng, hướng; người duyệt và lúc duyệt; nguồn (scan từ widget /
  scan từ measure / tạo tay). Metric hỏng: dải cảnh báo với `broken_reason`.
- **Bản chờ duyệt** (nếu có, **chỉ admin thấy** — quyết định của người viết: bản chờ chưa có hiệu lực, và lấy số của
  nó là API chỉ cho admin; người thường chỉ thấy bản đang chạy): hai định nghĩa và hai giá trị cạnh nhau như trên; admin có **Duyệt**
  (`POST /semantic/metrics/certify` với một id) và **Huỷ bản chờ** (`POST /semantic/metrics/:id/discard_pending`, hỏi
  xác nhận).
- Metric nháp: admin có nút **Duyệt**.
- **Định nghĩa**: đầy đủ, điều kiện lọc viết thành câu đọc được.
- **Chỉ tiêu**: bảng chỉ đọc.
- **Nơi đang dùng**: `GET /semantic/metrics/:id/usage` → danh sách dashboard → widget, click mở dashboard. Với tỷ lệ
  dùng metric này làm tử/mẫu: liệt kê các metric tỷ lệ đó (API mới ở "Thay đổi server" mục 5).
- **Lịch sử phiên bản**: các bản trong `versions` của `GET /semantic/metrics/:id`, mới nhất trên cùng, mỗi bản có người
  tạo, thời điểm, định nghĩa tóm tắt, nhãn "Đang chạy" / "Chờ duyệt".

### Xoá

- Admin bấm Xoá → tải `usage` và các metric tỷ lệ dùng metric này. Không có gì: hộp xác nhận thường. Có: hộp xác nhận
  liệt kê widget (theo dashboard) và metric tỷ lệ sẽ hỏng, nút "Vẫn xoá" gửi `DELETE …?force=true`.

### Thay đổi server (thêm mới, không đổi API cũ)

1. `POST /semantic/measures/parse` (đăng nhập): `{ db_name, tbl_name, expression }` → `{ measure }` (cây
   `MeasureExpr`) hoặc 400 với lý do và vị trí lỗi. Dùng `MeasureParser.parseArithmetic`; cột không có trong bảng gốc là
   lỗi. `MeasureParser` hiện trả `Option` (không có vị trí lỗi): bổ sung để trả lý do và vị trí, giữ nguyên hành vi với
   scan.
2. `POST /semantic/preview` (admin): `{ definition, dimensions?, time_range?, limit? }` → cùng định dạng kết quả như
   `/semantic/query`. Chạy định nghĩa truyền vào (chưa lưu) qua cùng đường biên dịch và cùng quyền người gọi (RLS) như
   `/semantic/query`. `definition` kiểu tỷ lệ tham chiếu metric đã có, dùng bản đang chạy (hoặc nháp) của chúng.
3. `GET /semantic/metrics` thêm `sort` (`name` mặc định, `widget_count` = giảm dần theo số widget dùng, rồi theo tên).
4. Xem giá trị của bản chờ duyệt: trang chi tiết gọi `POST /semantic/preview` (mục 2) với định nghĩa của bản chờ.
   **Đã chọn cách này** (2026-12-16); tuỳ chọn `version: "published" | "pending"` của `/semantic/query` từng cân nhắc thì
   bỏ, vì cho cùng kết quả mà thêm một đường quyền riêng cho admin.

5. `GET /semantic/metrics/:id/ratios` (đăng nhập): các metric tỷ lệ có tử hoặc mẫu là metric này (bản nháp, đang chạy
   hoặc chờ duyệt), dùng lại logic `MetricService.ratiosUsing` hiện là private.
6. Mỗi phần tử của `GET /semantic/metrics` có thêm `definition` (định nghĩa đang có hiệu lực: bản đã duyệt, hoặc nháp
   nếu chưa duyệt) và `pending_definition` (bản chờ, nếu có). Lý do: duyệt xong thì server xoá `draft_definition`, nên
   danh sách không còn định nghĩa nào để tóm tắt, để hiện "tử ÷ mẫu", hay để lọc metric đơn cho ô chọn tỷ lệ. Đây là
   thêm trường vào API của chính dự án semantic (chưa client nào dùng), không phải đổi API cũ có trước dự án —
   quyết định của người viết.

Nguyên tắc "không đổi API cũ" áp cho các API có trước dự án semantic. API `/semantic/*` của Phần 1–2 chưa client nào
dùng, nên được **thêm trường** (không đổi, không bỏ trường đã có).

### Định dạng `format`

Server lưu `format` dạng chuỗi tự do và chưa có quy ước. Quy ước (áp cho cả Phần 3b và chatbot): `number`,
`percent`, `currency:<mã ISO>` (ví dụ `currency:VND`); không có = `number`. `percent` nghĩa là giá trị đã là tỷ lệ 0–1,
hiện ×100 kèm `%`.

## Để lại cho người xây

- Bố cục chi tiết, thành phần UI cụ thể, cách chia thành phần và hook (theo `react-clean-code`).
- Thư viện / thành phần biểu đồ nhỏ trong khung xem trước (dùng thứ web-v2 đã có).
- Chia nhỏ thành các bước giao hàng; nên làm thay đổi server trước.
