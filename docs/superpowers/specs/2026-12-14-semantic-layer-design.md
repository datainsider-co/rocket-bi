# Semantic layer cho RocketBI

Ngày: 2026-12-14 · Trạng thái: chờ duyệt bản cuối

## Bối cảnh và lý do

RocketBI sẽ có chatbot (dự án sau) để:

1. trả lời câu hỏi về dữ liệu, tự tìm ra dataset phù hợp;
2. hiển thị câu trả lời thành widget;
3. trả lời câu hỏi về một dashboard có sẵn ("dashboard báo cáo tuần này số liệu có ổn không").

Để chatbot trả lời đúng và khớp với dashboard, LLM không được tự viết SQL. Nó phải chọn từ một **danh mục metric có tên
và định nghĩa rõ ràng**. Danh mục này là semantic layer: nguồn định nghĩa số liệu nghiệp vụ duy nhất, **dùng chung cho
dashboard và chatbot** để hai bên ra cùng một con số và liên kết được với nhau (widget của chatbot thêm được vào
dashboard; chatbot hiểu mỗi widget trên dashboard là metric gì và chỉ tiêu của nó).

Tài liệu này chỉ thiết kế semantic layer. Chatbot là dự án thứ hai, dựng trên lớp này.

## Mục tiêu

- Thực thể **Metric** cấp tổ chức, có cấu trúc, được server biên dịch xuống query DSL hiện có và chạy qua engine hiện có.
- **Bán tự động**: scan sinh ra bản **nháp**; admin sửa và **duyệt** thành bản chính thức.
- Dashboard (web-v2) chọn được metric trong chart builder; widget giữ **liên kết** tới metric.
- API cho phép client khác (agent chatbot) liệt kê metric chính thức và chạy truy vấn theo metric.
- Metric mang chỉ tiêu và hướng tốt/xấu, để sau này trả lời "có ổn không".

## Không làm (non-goals)

- Chatbot, agent service, khung chat: dự án sau.
- Đánh giá "ổn / không ổn" (so sánh với chỉ tiêu, phát hiện bất thường): dự án chatbot. Lớp này chỉ lưu chỉ tiêu.
- Metric dẫn xuất phức tạp (metric của metric nhiều tầng, window, cohort, cumulative). Chỉ có loại *đơn* và *tỷ lệ*.
- Hỗ trợ metric trong web v1 (Vue). `web/` là bản chỉ đọc theo `web-v2/docs/MIGRATION.md`.
- Chuyển đổi dashboard cũ sang metric. Widget chọn cột trực tiếp vẫn chạy như hiện nay.
- Dùng engine semantic bên ngoài (Cube, dbt MetricFlow).

## Điều phải tránh (anti-goals)

- Hai nguồn định nghĩa: metric tính một kiểu, dashboard tính một kiểu. Metric luôn biên dịch xuống engine hiện tại.
- Metric bỏ qua phân quyền: người dùng truy vấn metric không được thấy dữ liệu mà họ không xem được qua `/chart/query`.
- Scan lại ghi đè chỗ người dùng đã sửa.
- Danh mục ngập nháp vô nghĩa (mỗi cột số một metric) khiến admin không duyệt nổi.

## Ràng buộc

- Server: Scala 2.12, Finatra 20.5, Java 8 (`server/`). Metadata schema lưu trong SSDB (`SchemaMetadataStorage`),
  dashboard lưu MySQL (`MySqlDashboardRepository`).
- Query DSL hiện có: `Field` (`TableField`, `ExpressionField`, `CalculatedField`, `ViewField`), `Function`
  (`Select`, `GroupBy`, `Sum`, `Count`, `CountDistinct`, `Avg`, `Min`, `Max`, …), `Condition`; tự join theo
  `Relationship` trong `QueryService`.
- Đã có: measure (`TableSchema.expressionColumns`), cột calculated, mô tả cột, relationship, worker quét schema
  (`RefreshSchemaWorker`).
- web-v2: React, không thư viện state ngoài, chart builder theo `web-v2/docs/CHART_BUILDER.md`; `extra_data` giữ đúng
  format v1. Nguyên tắc "API không đổi" của migration được nới cho dự án này: **thêm** API mới, không đổi API cũ.
- Chỉ **admin của tổ chức** được tạo, sửa, xoá, duyệt metric và chạy scan (dùng phân quyền admin sẵn có). Người dùng
  khác chỉ xem danh mục và dùng metric.

## Các cách đã cân nhắc

| Cách | Được | Mất | Kết luận |
|---|---|---|---|
| A. Mở rộng measure sẵn có (thêm trạng thái, tên khác, chỉ tiêu vào `expressionColumns`) | Ít việc; dashboard dùng được ngay | Gắn một bảng; định nghĩa là chuỗi SQL tự do, máy khó tự sinh/kiểm tra, LLM khó hiểu; không có danh mục cấp tổ chức | Loại |
| **B. Thực thể Metric mới, có cấu trúc, biên dịch xuống DSL hiện có** | Tự sinh và kiểm tra được từng phần; LLM đọc hiểu; một danh mục chung; engine giữ nguyên | Nhiều việc: lưu trữ, API, bộ biên dịch, chart builder | **Chọn** |
| C. Nhúng Cube / MetricFlow | Trưởng thành | Hai engine tính số song song với dashboard | Loại |

Người dùng chọn B.

## Thiết kế

### Mô hình

**Metric** (cấp tổ chức):

| Trường | Ý nghĩa |
|---|---|
| `id`, `org_id` | |
| `name` | khoá máy, duy nhất trong tổ chức, `snake_case` (`doanh_thu`) |
| `display_name`, `description` | |
| `synonyms` | tên gọi khác (`revenue`, `GMV`) |
| `type` | `simple` hoặc `ratio` |
| `simple`: `measure` + `aggregation` | `measure` là một cột hoặc biểu thức số học **có cấu trúc** (cây gồm tham chiếu cột, hằng số, `+ - * /`) trên các cột của **một** bảng gốc (`orders.amount - orders.discount`); không nhận SQL tự do. `aggregation` ∈ SUM, COUNT, COUNT_DISTINCT, AVG, MIN, MAX |
| `ratio`: `numerator`, `denominator` | tham chiếu tới hai metric `simple` |
| `filters` | điều kiện mặc định luôn áp (`orders.status != 'cancelled'`), dùng `Condition` của DSL |
| `time_field` | cột thời gian mặc định (`orders.created_at`) |
| `format` | số, tiền, phần trăm; đơn vị |
| `direction` | `up_is_good`, `down_is_good`, `neutral` |
| `targets` | bảng con: `{grain: day/week/month/quarter/year, value, valid_from?, valid_to?}`; tuỳ chọn. Chưa có chỉ tiêu theo dimension (theo vùng…), nhưng bảng con để thêm sau không phải đổi schema metric |
| `status` | `draft` (chưa từng duyệt), `certified`, `broken` |
| `published_version`, `pending_version` | xem "Phiên bản" bên dưới |
| `source` | `scan_widget`, `scan_measure`, `manual` + bằng chứng (số widget dùng, id widget) |
| `user_modified` | đánh dấu người đã sửa, để scan không ghi đè |
| `certified_by`, `certified_at`, `updated_by`, `updated_at` | |

**Dimension** không khai báo tay cho từng metric. Chiều được phép chia của một metric = các cột của bảng gốc và của mọi
bảng nối được tới bảng gốc qua `Relationship` **cấp tổ chức** (không dùng relationship riêng của dashboard, để metric ra
cùng số ở mọi nơi), và **chỉ theo hướng nhiều-một** (từ bảng gốc sang bảng tra cứu), để join không nhân bản dòng làm
phồng SUM/COUNT. `Relationship` hiện chưa có cardinality: thêm trường này; scan tự suy ra bằng cách kiểm tra khoá phía
"một" có duy nhất không, admin sửa được. Mỗi cột có thể có thêm metadata semantic cấp tổ chức (tên hiển thị, mô
tả, tên khác, ẩn khỏi danh mục), lưu riêng (xem "Lưu trữ").

### Biên dịch

Một **truy vấn metric** gồm: danh sách metric, danh sách dimension (field + scalar function thời gian tuỳ chọn), filter
bổ sung, khoảng thời gian trên `time_field`, sort, limit.

Server biên dịch thành `ChartSetting`/`Query` của DSL hiện có:

- `simple` → hàm tổng hợp tương ứng trên `measure` (biểu thức đi qua cơ chế `ExpressionField`/`SelectExpression`).
- `filters` của metric → `Condition` áp riêng cho metric đó. Khi nhiều metric có filter khác nhau trong cùng truy vấn,
  dùng tổng hợp có điều kiện (kiểu `sumIf`) thay vì `WHERE` chung.
- `ratio` → biểu thức chia hai tổng hợp, chặn chia cho 0.
- dimension → `GroupBy`; join do `QueryService` lo qua relationship sẵn có.
- Truy vấn trộn metric có **bảng gốc hoặc `time_field` khác nhau** (kể cả `ratio` có tử và mẫu khác bảng): biên dịch
  mỗi nhóm cùng bảng gốc thành một truy vấn con, khoảng thời gian áp lên `time_field` của từng metric, rồi ghép kết quả
  theo các dimension. Dimension phải khả dụng cho mọi metric trong truy vấn, nếu không thì trả lỗi rõ ràng.
- Biểu thức `measure` có cấu trúc nên server tự sinh SQL cho từng engine qua `SqlBuilder` hiện có, và tự liệt kê được cột
  được tham chiếu (cho kiểm tra `broken` và gom nhóm khi scan).

Sau đó chạy đúng đường `/chart/query` đang dùng, nên phân quyền, RLS và boost/cache giữ nguyên.

### Liên kết widget ↔ metric

Widget dùng metric lưu **tham chiếu** (id metric) trong query setting, không lưu bản sao công thức. Khi metric được sửa,
mọi widget dùng nó đổi theo. Cần một kiểu mới trong DSL (ví dụ `MetricField`/`MetricFunction`) được server mở rộng
thành công thức lúc chạy. Widget dùng metric không mở được trong chart builder v1.

Sao chép dashboard trong cùng tổ chức giữ nguyên tham chiếu. Khi dashboard ra khỏi tổ chức (template, chia sẻ sang
tổ chức khác), tham chiếu đi kèm `name` của metric; bên nhận ánh xạ theo `name`, không có metric trùng tên thì widget
thành lỗi "thiếu metric".

Metric bị xoá hoặc `broken` → widget hiện lỗi rõ ràng (tên metric và lý do), không âm thầm ra số sai. Xoá metric đang
được widget dùng cần xác nhận và hiển thị danh sách widget bị ảnh hưởng.

### Bán tự động

Một job scan, chạy khi `RefreshSchemaWorker` phát hiện schema thay đổi và khi admin bấm "Quét lại":

1. **Từ widget đang có** (nguồn chính): gom các cặp *(bảng gốc, hàm tổng hợp, biểu thức, filter)* giống nhau trên các
   chart của tổ chức; mỗi nhóm thành một metric nháp, kèm số widget dùng làm bằng chứng.
2. **Từ measure sẵn có** (`expressionColumns`): chỉ những measure tách được thành `aggregation(biểu thức số học)` hoặc
   tỷ lệ của hai cái đó mới thành metric nháp; measure khác (SQL tổng hợp tự do) bị bỏ qua và vẫn dùng được như hiện nay.
3. **Kiểm tra sức khoẻ**: metric tham chiếu cột hoặc bảng không còn tồn tại → `broken`.

Không sinh metric nháp từ mọi cột số. Scan không ghi đè metric có `user_modified = true`; nếu phát hiện nhóm giống một
metric đã có thì chỉ cập nhật bằng chứng.

Gợi ý mô tả và tên khác bằng LLM nằm ngoài dự án này (làm trong agent service sau, ghi vào qua API).

### Phiên bản

Định nghĩa (measure, aggregation, filter, time field, ratio) được lưu thành các **phiên bản** bất biến trong bảng
`metric_version`. Mỗi metric trỏ tới:

- `published_version`: phiên bản đã duyệt, là thứ **mọi widget và chatbot dùng**;
- `pending_version`: bản sửa đang chờ duyệt (tối đa một).

Quy tắc:

- Sửa định nghĩa của metric `certified` tạo/ghi đè `pending_version`; `published_version` vẫn chạy, metric vẫn
  `certified`, vẫn có trong danh mục của chatbot. Duyệt → `pending` thành `published`. Huỷ → bỏ `pending`.
- Metric `draft` chưa có `published_version`; widget dùng nó chạy theo bản nháp hiện tại (có nhãn).
- Sửa tên hiển thị, mô tả, tên khác, chỉ tiêu, format: áp ngay, không qua phiên bản.
- Form sửa cho xem preview số của bản chờ duyệt cạnh bản đang chạy.
- Lịch sử phiên bản xem được trên trang chi tiết metric.

### Duyệt và quyền

- Chỉ admin tổ chức: tạo, sửa, xoá, duyệt (hàng loạt được), huỷ bản chờ, chạy scan, sửa cardinality relationship.
- Mọi người dùng đăng nhập: xem danh mục, dùng metric trong chart builder (cả `draft` có nhãn và `certified`), chạy
  truy vấn metric. API danh mục cho agent mặc định chỉ trả `certified`, dùng `published_version`.

### API (thêm mới)

- `GET/POST/PUT/DELETE /semantic/metrics` — CRUD, lọc theo trạng thái, tìm theo tên/tên khác.
- `POST /semantic/metrics/certify` — duyệt một hoặc nhiều metric (admin).
- `POST /semantic/metrics/scan` — quét lại (admin).
- `GET /semantic/catalog` — danh mục cho client: metric (lọc `certified`), dimension khả dụng cho từng metric, mô tả.
- `POST /semantic/query` — chạy truy vấn metric; trả cùng định dạng kết quả như `/chart/query`. Tuỳ chọn trả kèm
  query setting đã biên dịch để client lưu thành widget.
- `GET /semantic/metrics/:id/usage` — các widget/dashboard dùng metric.

API ghi (tạo, sửa, xoá, duyệt, huỷ bản chờ, scan) yêu cầu admin tổ chức. API đọc và truy vấn yêu cầu đăng nhập; truy
vấn chạy bằng quyền của người gọi (RLS như `/chart/query`).

### Lưu trữ

Bảng MySQL mới (cùng nơi với dashboard), ví dụ schema `semantic`: `metric`, `metric_version`, `metric_target`, `column_semantic` (metadata cột cấp tổ
chức). Script tạo bảng đặt cạnh `server/sql/*.sql`.

### Giao diện web-v2

- **Trang Metrics** (trong khu quản lý dữ liệu):
  - danh sách, lọc Nháp / Chính thức / Hỏng; xếp nháp theo số widget dùng;
  - mỗi dòng: tên, định nghĩa tóm tắt, số widget dùng, giá trị thử (kỳ gần nhất);
  - chọn nhiều + "Duyệt" (admin);
  - form sửa metric với preview giá trị;
  - trang chi tiết: định nghĩa, chỉ tiêu, nơi đang dùng.

```
Metric chờ duyệt (24)                      [Duyệt đã chọn] [Quét lại]
☑ doanh_thu   SUM(amount-discount), bỏ đơn hủy   12 widget   1,2 tỷ (T11)
☑ so_don      COUNT(order_id)                      8 widget   4.310
```

- **Chart builder**: cây field có thêm nhóm "Metrics" (chính thức trước, nháp có nhãn); kéo metric vào zone giá trị
  như kéo một field đã tổng hợp. Lưu `extra_data` theo format v1 cộng thêm khoá cho metric.

## Để lại cho người xây

- Tên chính xác của kiểu mới trong DSL và cách Jackson (de)serialize nó.
- Cách hiển thị lỗi widget khi metric hỏng, trong khuôn khổ error state đã có của web-v2.
- Chia nhỏ thành các bước giao hàng.
