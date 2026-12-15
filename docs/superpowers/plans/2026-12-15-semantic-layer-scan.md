# Semantic layer — Phần 2: scan sinh nháp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Server tự sinh metric **nháp** từ widget và measure đang có, đánh dấu metric `broken` khi cột/bảng biến mất
(và tự hồi phục khi chúng quay lại), tự suy ra cardinality của relationship, lưu metadata semantic của cột; chạy khi
admin bấm "Quét lại" và sau mỗi lần refresh schema.

**Architecture:** Package mới `co.datainsider.semantic.scan`. Hai bộ thu hoạch thuần (widget, measure) biến dữ liệu
sẵn có thành **ứng viên** `(định nghĩa, bằng chứng, tên gợi ý)`; `MetricScanService` gom ứng viên, đối chiếu với metric
đã có theo định nghĩa chuẩn hoá, tạo nháp qua `MetricRepository`, cập nhật bằng chứng, chạy kiểm tra sức khoẻ và suy
cardinality. Schema đọc qua một cổng `SchemaLookup` để test không phụ thuộc `MockSchemaClientService`.

**Tech Stack:** Scala 2.12, Finatra 20.5, Guice, JdbcClient (MySQL), Jackson (`Serializer`), ScalaTest
(`FunSuite`, `IntegrationTest`, `FeatureTest`, testcontainers qua `TestContainerModule`).

**Spec:** `docs/superpowers/specs/2026-12-14-semantic-layer-design.md` (mục "Bán tự động", "Mô hình" — Dimension,
"Liên kết widget ↔ metric", "Lưu trữ"). Dựng trên Phần 1:
`docs/superpowers/plans/2026-12-14-semantic-layer-server-core.md` (nhánh `feat/haonn/semantic-layer`).

## Global Constraints

- Chỉ **admin của tổ chức** được chạy scan và sửa metadata cột: `permissionFilter.requireAllRoles(Roles.ADMIN.toString)`.
  Đọc metadata cột: chỉ cần đăng nhập.
- Thêm API mới, **không đổi** request/response của API cũ.
- Scan **không** sinh metric từ mọi cột số; chỉ từ widget đang có (`source = "scan_widget"`) và measure tách được
  (`source = "scan_measure"`). Metric tạo tay giữ `source = "manual"`.
- Scan **không ghi đè** định nghĩa, tên, tên hiển thị, mô tả, tên khác, format, chỉ tiêu của metric đã có (dù
  `user_modified` hay không); khi ứng viên trùng định nghĩa với metric đã có thì **chỉ cập nhật bằng chứng**.
- Metric do scan tạo luôn ở `status = "draft"`, `user_modified = false`. Scan không bao giờ tự duyệt.
- Measure của nháp vẫn theo luật Phần 1: cây `ColumnRef`/`NumberLit`/`BinaryOp(+ - * /)` trên **một** bảng gốc,
  `aggregation` ∈ `SUM`, `COUNT`, `COUNT_DISTINCT`, `AVG`, `MIN`, `MAX`; filter chỉ gồm các loại Phần 1 cho phép, trên
  `TableField` của bảng gốc. Ứng viên nào không biểu diễn được thì **bỏ qua**, không lỗi.
- Scan chỉ điền cardinality cho relationship cấp tổ chức đang `None`; không bao giờ đổi giá trị đã có.
- `broken` chỉ do kiểm tra sức khoẻ đặt; hồi phục về `certified` nếu có `published_version_id`, ngược lại `draft`.
- Mã metric sinh ra khớp `^[a-z][a-z0-9_]{0,62}$`, duy nhất trong tổ chức (trùng thì thêm `_2`, `_3`, …).
- Commit theo skill `/commit` của repo: không có dòng `Co-Authored-By` hay dòng ghi công nào.

## Review Focus

1. Chạy scan hai lần liên tiếp trên cùng dữ liệu → lần hai không tạo metric mới, chỉ cập nhật bằng chứng (Task 7).
2. Metric admin đã sửa (`user_modified = true`) trùng định nghĩa với một nhóm widget → tên/mô tả/định nghĩa giữ nguyên,
   chỉ bằng chứng đổi (Task 7).
3. Một widget có JSON lạ hoặc hàm tổng hợp trên biểu thức SQL tự do → widget đó bị bỏ qua, scan vẫn xong cho phần còn
   lại (Task 4).
4. Bảng gốc bị xoá rồi tạo lại → metric `certified` thành `broken` (có lý do), rồi về lại `certified` với
   `published_version` cũ, không mất phiên bản (Task 3).
5. Relationship admin đã đặt cardinality, dữ liệu thực tế mâu thuẫn → scan không đổi (Task 6).

---

## File Structure

```
server/src/main/scala/co/datainsider/semantic/
  domain/Metric.scala                    # + MetricEvidence, Metric.evidence, Metric.brokenReason, MetricSources
  repository/MetricRepository.scala      # + cột evidence, broken_reason
  repository/ColumnSemanticRepository.scala   # mới
  service/SchemaLookup.scala             # mới: cổng đọc schema
  service/MetricHealthChecker.scala      # mới
  service/MetricService.scala            # dùng health checker khi duyệt/sửa; lý do broken
  service/ColumnSemanticService.scala    # mới
  service/SemanticCatalogService.scala   # áp metadata cột
  scan/MeasureParser.scala               # mới (pure)
  scan/ScanCandidate.scala               # mới: ứng viên + khoá chuẩn hoá (pure)
  scan/WidgetMetricHarvester.scala       # mới (pure)
  scan/MeasureMetricHarvester.scala      # mới (pure)
  scan/CardinalityInferrer.scala         # mới
  scan/MetricScanService.scala           # mới
  scan/SemanticSchemaRefreshListener.scala    # mới
  controller/SemanticController.scala    # + scan, columns
  module/SemanticModule.scala            # bindings
server/src/main/scala/co/datainsider/schema/service/SchemaRefreshListener.scala  # mới: trait hook
server/src/main/scala/co/datainsider/schema/service/RefreshSchemaService.scala   # gọi hook sau refresh
server/src/main/scala/co/datainsider/schema/module/RefreshSchemaModule.scala     # truyền hook
server/src/main/scala/co/datainsider/bi/repository/SchemaManager.scala           # cột mới + bảng column_semantic
server/conf/{local,development,production}.conf                                  # field list + bảng mới
server/src/test/scala/co/datainsider/semantic/...                                # test cạnh từng phần
```

Lệnh chạy một suite: `cd server && mvn -q test -Dsuites=<FQCN>` (test tích hợp cần Docker).

---

### Task 1: Tách biểu thức measure

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/scan/MeasureParser.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/scan/MeasureParserTest.scala`

**Interfaces:**
- Consumes: `MeasureExpr`, `ColumnRef`, `NumberLit`, `BinaryOp`, `Aggregations` (Phần 1).
- Produces:
  - `case class ParsedAggregate(aggregation: String, measure: MeasureExpr)`
  - `sealed trait ParsedMeasure`; `case class ParsedSimple(agg: ParsedAggregate)`;
    `case class ParsedRatio(numerator: ParsedAggregate, denominator: ParsedAggregate)`
  - `object MeasureParser { def parseArithmetic(sql: String): Option[MeasureExpr]; def parseMeasure(sql: String): Option[ParsedMeasure] }`

Ngữ pháp (không phân biệt hoa thường, bỏ khoảng trắng): định danh `[A-Za-z_][A-Za-z0-9_]*`, có thể bọc trong `` ` ``
hoặc `"`, có thể có tiền tố `tbl.` (bỏ tiền tố); số thập phân; `+ - * /` với ưu tiên thường; ngoặc. Tổng hợp:
`SUM|AVG|MIN|MAX(arith)`, `COUNT(arith)`, `COUNT(DISTINCT arith)` → `COUNT_DISTINCT`. Tỷ lệ: đúng một `agg / agg`
ở mức ngoài cùng (cho phép bọc ngoặc). Mọi thứ khác (hàm khác, `CASE`, `IF`, chuỗi, `*`, `COUNT()` rỗng, dư ký tự) →
`None`. Viết bằng recursive descent tay; không thêm thư viện.

- [ ] **Step 1: Viết test thất bại** — `MeasureParserTest extends FunSuite`:
  - `parseArithmetic("amount - discount") == Some(BinaryOp("-", ColumnRef("amount"), ColumnRef("discount")))`
  - `parseArithmetic("(price * qty) / 100")` == `Some(BinaryOp("/", BinaryOp("*", ColumnRef("price"), ColumnRef("qty")), NumberLit(100)))`
  - `parseArithmetic("a + b * c")` → `BinaryOp("+", a, BinaryOp("*", b, c))`
  - `parseArithmetic("`orders`.`amount`") == Some(ColumnRef("amount"))`
  - `parseMeasure("sum(amount - discount)") == Some(ParsedSimple(ParsedAggregate("SUM", BinaryOp("-", ColumnRef("amount"), ColumnRef("discount")))))`
  - `parseMeasure("COUNT(DISTINCT customer_id)")` → `ParsedSimple(ParsedAggregate("COUNT_DISTINCT", ColumnRef("customer_id")))`
  - `parseMeasure("sum(revenue) / count(order_id)")` → `ParsedRatio(SUM revenue, COUNT order_id)`
  - `None` cho: `"sumIf(amount, status = 'ok')"`, `"sum(amount) / sum(qty) / 2"`, `"count(*)"`, `"amount"`
    (không có tổng hợp), `"sum(case when x then 1 end)"`, `"sum(amount) + 1"`, `""`.
- [ ] **Step 2: Chạy** `mvn -q test -Dsuites=co.datainsider.semantic.scan.MeasureParserTest` → FAIL (chưa có class).
- [ ] **Step 3: Viết** `MeasureParser` theo ngữ pháp trên.
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Parse measure expressions into metric definitions`.

### Task 2: Bằng chứng, lý do hỏng và nâng cấp bảng `metric`

**Files:**
- Modify: `server/src/main/scala/co/datainsider/semantic/domain/Metric.scala`
- Modify: `server/src/main/scala/co/datainsider/semantic/repository/MetricRepository.scala`
- Modify: `server/src/main/scala/co/datainsider/bi/repository/SchemaManager.scala`
- Modify: `server/conf/{local,development,production}.conf`
- Modify: `server/src/main/scala/co/datainsider/semantic/service/MetricService.scala` (chỗ dựng `Metric`)
- Test: `server/src/test/scala/co/datainsider/semantic/repository/MetricRepositoryTest.scala`

**Interfaces:**
- Produces:
  - `case class MetricEvidence(widgetCount: Int, widgetIds: Seq[Long], dashboardIds: Seq[Long], measure: Option[String])`
    — `widgetIds`, `dashboardIds` giữ tối đa 50 phần tử; `measure` là `db.tbl.column` của measure nguồn.
  - `Metric` thêm hai trường **cuối**: `evidence: Option[MetricEvidence] = None`, `brokenReason: Option[String] = None`.
  - `object MetricSources { val Manual = "manual"; val ScanWidget = "scan_widget"; val ScanMeasure = "scan_measure" }`
  - `MetricRepository.listAll(orgId: Long): Future[Seq[Metric]]` — mọi metric của tổ chức, mọi trạng thái (scan cần).
  - Cột MySQL: `evidence TEXT NULL` (JSON qua `Serializer`), `broken_reason TEXT NULL`.

- [ ] **Step 1: Viết test thất bại** trong `MetricRepositoryTest`:
  - tạo metric có `evidence = Some(MetricEvidence(3, Seq(1,2,3), Seq(9), None))`, `brokenReason = Some("table x missing")`
    → `get` trả đúng hai trường; `update` với `evidence = None` → đọc lại `None`.
  - `listAll(orgId)` trả cả draft, certified, broken của tổ chức, không trả metric tổ chức khác.
  - **Nâng cấp:** tạo bảng metric kiểu Phần 1 (không có hai cột mới) trong một tên bảng tạm, gọi
    `ensureMetricTable` → trả `true` và bảng có `evidence`, `broken_reason`.
- [ ] **Step 2: Chạy** `mvn -q test -Dsuites=co.datainsider.semantic.repository.MetricRepositoryTest` → FAIL.
- [ ] **Step 3: Viết.** `createMetricTable` có hai cột mới. `ensureMetricTable`: bảng đã có mà thiếu cột trong
  `{evidence, broken_reason}` → `ALTER TABLE ... ADD COLUMN` cho từng cột thiếu, rồi kiểm tra field như cũ. Thêm hai
  tên cột vào `database_schema.table.metric.fields` ở cả ba file conf. `MetricService.create` đặt hai trường `None`.
- [ ] **Step 4: Chạy lại** suite trên và `MetricServiceTest` → PASS.
- [ ] **Step 5: Commit** — `Store metric evidence and broken reasons`.

### Task 3: Kiểm tra sức khoẻ metric

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/service/SchemaLookup.scala`
- Create: `server/src/main/scala/co/datainsider/semantic/service/MetricHealthChecker.scala`
- Modify: `server/src/main/scala/co/datainsider/semantic/service/MetricService.scala`
- Modify: `server/src/main/scala/co/datainsider/semantic/module/SemanticModule.scala`,
  `server/src/test/scala/co/datainsider/bi/module/TestModule.scala` (hoặc nơi test bindings Phần 1 đang ở)
- Test: `server/src/test/scala/co/datainsider/semantic/service/MetricHealthCheckerTest.scala`,
  `server/src/test/scala/co/datainsider/semantic/service/MetricServiceTest.scala`

**Interfaces:**
- Consumes: Task 2; `SchemaClientService.getTable/getDatabases/getDatabaseSchema`; `MetricSqlRenderer.referencedColumns`.
- Produces:
  - `trait SchemaLookup { def getTable(orgId: Long, db: String, tbl: String): Future[Option[TableSchema]]; def listTables(orgId: Long): Future[Seq[TableSchema]] }`;
    `class SchemaClientLookup(client: SchemaClientService) extends SchemaLookup` (`NotFoundError` → `None`);
    `class InMemorySchemaLookup(tables: Seq[TableSchema]) extends SchemaLookup` trong **test**.
  - `trait MetricHealthChecker { def check(orgId: Long, d: MetricDefinition): Future[Option[String]] }` —
    `None` = khoẻ, `Some(lý do)` = hỏng.
  - `MetricService.refreshHealth(orgId: Long, id: Long): Future[Metric]` — đặt/xoá `broken` theo luật Global Constraints.

Luật kiểm tra: simple → bảng tồn tại; mọi cột trong `referencedColumns`, cột trong filter và `timeField` có trong
`columns` của bảng (so tên không phân biệt hoa thường). Lý do có dạng `table sales.orders not found` hoặc
`column sales.orders.discount not found`. Ratio → hai metric thành phần tồn tại, không `broken`, và định nghĩa hiệu
lực của chúng khoẻ; lý do `component metric 'x' is broken: <lý do của x>` hoặc `component metric id 7 not found`.
Định nghĩa được kiểm: định nghĩa hiệu lực (published nếu có, ngược lại draft).

Thay đổi `MetricService`:
- `certify`: kiểm định nghĩa sắp duyệt; hỏng → `BadRequestError` chứa lý do, không duyệt metric nào trong lô; khoẻ →
  `brokenReason = None`.
- `update` của metric `broken`: sau khi lưu, gọi `refreshHealth`.
- `effectiveDefinition` của metric `broken`: thông báo `metric 'x' is broken: <brokenReason>`.

- [ ] **Step 1: Viết test thất bại** — `MetricHealthCheckerTest` (dùng `InMemorySchemaLookup`, `InMemoryMetricRepository`):
  - simple trên bảng có đủ cột → `None`.
  - thiếu bảng → `Some("table sales.orders not found")`; thiếu cột measure `discount` → chứa `"discount"`;
    thiếu cột filter `status` → chứa `"status"`; thiếu `timeField` → chứa tên cột đó.
  - ratio có mẫu số `broken` → chứa `"component metric"` và tên mẫu số.
  - `MetricServiceTest`: metric certified (có `publishedVersionId = Some(v)`), bảng mất → `refreshHealth` cho
    `status == "broken"`, `brokenReason.isDefined`, `publishedVersionId == Some(v)`; bảng quay lại → `refreshHealth`
    cho `status == "certified"`, `brokenReason == None`, `publishedVersionId == Some(v)` (Review Focus 4).
  - draft hỏng hồi phục → `status == "draft"`.
  - `certify` một metric có định nghĩa hỏng → `BadRequestError` chứa lý do; metric khác trong cùng lô không đổi.
  - `effectiveDefinition` của metric broken → lỗi chứa `brokenReason`.
- [ ] **Step 2: Chạy** hai suite → FAIL.
- [ ] **Step 3: Viết** theo Interfaces; bind `SchemaLookup` → `SchemaClientLookup` và `MetricHealthChecker` trong
  `SemanticModule`; test bindings dùng `InMemorySchemaLookup` khi suite cần.
- [ ] **Step 4: Chạy lại** hai suite và các suite semantic Phần 1 (`MetricServiceTest`, `MetricExpanderTest`,
  `SemanticQueryServiceTest`) → PASS.
- [ ] **Step 5: Commit** — `Mark metrics broken when their columns disappear and recover them`.

### Task 4: Thu hoạch ứng viên từ widget

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/scan/ScanCandidate.scala`
- Create: `server/src/main/scala/co/datainsider/semantic/scan/WidgetMetricHarvester.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/scan/WidgetMetricHarvesterTest.scala`

**Interfaces:**
- Consumes: Task 1 `MeasureParser.parseArithmetic`; Task 2 `MetricEvidence`; `MetricValidator.validate` (Phần 1);
  `Dashboard`, `Widget`, `ChartSetting`, `Function`, `Condition`, `TableField`, `ExpressionField`, `CalculatedField`.
- Produces:
  - `case class ScanCandidate(definition: SimpleDefinition, suggestedName: String, displayName: String, source: String, evidence: MetricEvidence)`
  - `object CandidateKey { def of(d: MetricDefinition): String }` — JSON chuẩn hoá: filter làm phẳng `And` lồng nhau
    rồi sắp theo JSON từng điều kiện; tên db/bảng/cột viết thường. Hai định nghĩa cùng nghĩa → cùng khoá.
  - `object MetricNames { def suggest(d: SimpleDefinition): String }` —
    `<agg viết thường>_<tbl>_<các cột trong measure nối bằng _>`, ký tự ngoài `[a-z0-9_]` thành `_`, bắt đầu bằng
    chữ, cắt còn 63 ký tự (ví dụ `sum_orders_amount_discount`).
  - `object WidgetMetricHarvester { def harvest(dashboards: Seq[Dashboard], tables: Map[(String, String), TableSchema]): Seq[ScanCandidate] }`
    — đã gộp theo `CandidateKey`, mỗi khoá một ứng viên, sắp theo `widgetCount` giảm dần.

Luật cho mỗi widget (duyệt cây JSON của widget như `MetricUsageFinder`, bỏ qua cây con `filters` và `sorts` khi tìm
hàm tổng hợp; bọc mỗi widget trong `Try`, lỗi thì bỏ widget):
- Hàm có `class_name` ∈ `sum, count, count_distinct, avg, min, max`, không có `scalar_function`, với `field` là
  `TableField` → measure `ColumnRef(fieldName)`; là `ExpressionField`/`CalculatedField` → `parseArithmetic(expression)`,
  `None` thì bỏ. `TableColumn` chứa `metric` (`MetricFunction`) thì bỏ.
- Bảng gốc = `(dbName, tblName)` của field; phải có trong `tables`.
- Filter của widget: `ChartSetting.filters` là mảng nối bằng **OR**; chỉ nhận khi mảng có ≤ 1 phần tử (nhiều hơn →
  bỏ phần filter của widget đó và bỏ luôn ứng viên). Làm phẳng `And`; điều kiện trên cột **ngày/giờ** của bảng gốc
  bị bỏ (đó là khoảng thời gian, không phải định nghĩa); điều kiện trên bảng **khác** bị bỏ (đó là lát cắt theo
  dimension); điều kiện còn lại phải qua `MetricValidator` (loại và bảng gốc), không qua thì bỏ ứng viên.
- `timeField`: cột ngày/giờ của bảng gốc xuất hiện nhiều nhất trong `GroupBy` hoặc filter ngày của các widget cùng
  khoá; không có thì cột ngày/giờ duy nhất của bảng; không có hoặc nhiều hơn một thì `None`.
- `displayName`: `TableColumn.name` xuất hiện nhiều nhất trong nhóm (hoà thì theo thứ tự chữ cái).
- `evidence`: `widgetCount` = số widget khác nhau, `widgetIds`/`dashboardIds` (≤ 50), `measure = None`.

- [ ] **Step 1: Viết test thất bại** — dựng `Dashboard` trong bộ nhớ (2 dashboard, 4 widget) trên bảng `sales.orders`
  (`amount` Double, `discount` Double, `status` String, `created_at` DateTime) và `sales.customers` (`region` String):
  - 3 widget `Sum(TableField(orders.amount))`, một trong số đó có filter `And(NotEqual(orders.status,"cancelled"), Equal(customers.region,"north"))`,
    một có filter `GreaterThan(orders.created_at, ...)` → ra **2** ứng viên: `SUM amount` (2 widget, filter rỗng) và
    `SUM amount` với filter `NotEqual(status)` (1 widget); khoá khác nhau.
  - widget `Sum(CalculatedField("amount - discount", ...))` → measure `BinaryOp("-", ...)`, tên `sum_orders_amount_discount`.
  - widget `Sum(ExpressionField("sumIf(amount, x)", ...))` → không ra ứng viên, các widget khác vẫn ra (Review Focus 3).
  - widget có JSON setting hỏng (dựng `Widget` mà serialize ném lỗi, hoặc cây JSON thiếu `field`) → bị bỏ, không ném.
  - widget dùng `MetricFunction` → bỏ.
  - widget có 2 phần tử trong `filters` → bỏ ứng viên của widget đó.
  - `timeField == Some("created_at")`; `displayName` là nhãn cột phổ biến nhất.
  - `CandidateKey.of` bằng nhau cho `And(A, B)` và `And(B, A)` và `And(A, And(B))`.
- [ ] **Step 2: Chạy** `mvn -q test -Dsuites=co.datainsider.semantic.scan.WidgetMetricHarvesterTest` → FAIL.
- [ ] **Step 3: Viết** theo luật trên.
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Harvest draft metric candidates from widgets`.

### Task 5: Thu hoạch ứng viên từ measure

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/scan/MeasureMetricHarvester.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/scan/MeasureMetricHarvesterTest.scala`

**Interfaces:**
- Consumes: Task 1, Task 4 (`ScanCandidate`, `MetricNames`).
- Produces:
  - `case class RatioCandidate(suggestedName: String, displayName: String, numerator: ScanCandidate, denominator: ScanCandidate, evidence: MetricEvidence)`
  - `case class MeasureHarvest(simples: Seq[ScanCandidate], ratios: Seq[RatioCandidate])`
  - `object MeasureMetricHarvester { def harvest(tables: Seq[TableSchema]): MeasureHarvest }`

Luật: với mỗi cột trong `TableSchema.expressionColumns`, biểu thức là `defaultExpression.map(_.expr)` (implementer
xác nhận đây là chỗ lưu SQL của measure; nếu khác, dùng đúng trường đang lưu và ghi vào report). `parseMeasure`:
`ParsedSimple` → một `ScanCandidate` trên bảng đó, `filters = Seq.empty`, `timeField` theo luật "cột ngày/giờ duy nhất";
`ParsedRatio` → `RatioCandidate` với hai thành phần (thành phần cũng có trong `simples`); `None` → bỏ. Tên gợi ý:
tên cột measure chuẩn hoá về `^[a-z][a-z0-9_]{0,62}$` (thành phần của tỷ lệ dùng `MetricNames.suggest`);
`displayName` = `displayName` của cột; `source = "scan_measure"`; `evidence.measure = Some("db.tbl.column")`,
`widgetCount = 0`.

- [ ] **Step 1: Viết test thất bại**:
  - bảng `sales.orders` có 3 measure (tên cột / tên hiển thị): `revenue`/`Revenue` = `sum(amount - discount)`,
    `aov`/`AOV` = `sum(amount) / count(order_id)`, `p90`/`P90` = `quantile(0.9)(amount)` → `simples` có `revenue`
    (`displayName == "Revenue"`) và hai thành phần của `aov`; `ratios` có đúng `aov`; `p90` không xuất hiện.
  - tên `Revenue 2024` → `revenue_2024`; tên bắt đầu bằng số `2024 rev` → bắt đầu bằng chữ (ví dụ `m_2024_rev`).
  - `evidence.measure == Some("sales.orders.revenue")`.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Harvest draft metric candidates from measures`.

### Task 6: Suy ra cardinality

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/scan/CardinalityInferrer.scala`
- Modify: `SemanticModule.scala`, test bindings
- Test: `server/src/test/scala/co/datainsider/semantic/scan/CardinalityInferrerTest.scala` (ClickHouse testcontainer)

**Interfaces:**
- Consumes: `RelationshipService.getGlobal/createOrUpdateGlobal`, `QueryExecutor.parseQuery/execute`,
  `Relationship.cardinality` (Phần 1).
- Produces:
  - `trait CardinalityInferrer { def infer(orgId: Long): Future[Int] }` — trả số relationship đã điền.
  - `object CardinalityRules { def decide(firstUnique: Boolean, secondUnique: Boolean): String }`.

Luật: chỉ xét relationship có `cardinality == None` và hai view đều là `TableView`. Một phía "duy nhất" khi các cột của
phía đó trong `fieldPairs` không có bộ giá trị lặp: chạy `ObjectQuery(functions = GroupBy(cột…) :+ Count(cột đầu),
aggregateConditions = Seq(AggregateGreaterThan(Count(cột đầu), "1")), queryViews = Seq(view), limit = Some(Limit(0, 1)))`
qua `QueryExecutor.parseQuery` rồi `execute`; có dòng → không duy nhất. `decide`: (false, true) → `many_to_one`;
(true, false) → `one_to_many`; (true, true) → `one_to_one`; (false, false) → `many_to_many`. Lỗi truy vấn của một
relationship → bỏ qua relationship đó (log), không làm hỏng cả lượt. Ghi lại bằng `createOrUpdateGlobal` một lần,
giữ nguyên mọi relationship khác.

- [ ] **Step 1: Viết test thất bại** — ClickHouse: `orders(order_id, customer_id)` có `customer_id` lặp,
  `customers(customer_id)` duy nhất, `profiles(customer_id)` duy nhất. Global relationships:
  orders→customers (`None`), customers→profiles (`None`), customers→orders (`None`), orders→customers thứ hai với
  `Some("many_to_many")` do admin đặt.
  - `infer` trả `3`; lần lượt `many_to_one`, `one_to_one`, `one_to_many`; relationship admin đặt vẫn `many_to_many`
    (Review Focus 5); tổng số relationship không đổi.
  - `CardinalityRules.decide` đủ bốn trường hợp (unit).
  - relationship trỏ bảng không tồn tại → bị bỏ qua, các relationship khác vẫn được điền.
- [ ] **Step 2: Chạy** `mvn -q test -Dsuites=co.datainsider.semantic.scan.CardinalityInferrerTest` → FAIL.
- [ ] **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Infer relationship cardinality from key uniqueness`.

### Task 7: Dịch vụ scan

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/scan/MetricScanService.scala`
- Modify: `SemanticModule.scala`, test bindings
- Test: `server/src/test/scala/co/datainsider/semantic/scan/MetricScanServiceTest.scala`

**Interfaces:**
- Consumes: Task 2 `listAll`, Task 3 `SchemaLookup`/`refreshHealth`, Task 4, Task 5, Task 6; `DashboardRepository.list`
  (phân trang như `MetricUsageFinder`); `MetricRepository.create/update`; `MetricValidator`.
- Produces:
  - `case class ScanReport(created: Int, evidenceUpdated: Int, broken: Int, recovered: Int, cardinalitiesInferred: Int, skippedWidgets: Int)`
  - `trait MetricScanService { def scan(orgId: Long, user: String): Future[ScanReport] }`
  - Gọi `scan` khi tổ chức đang có một lượt chạy → `BadRequestError("a metric scan is already running for this organization")`
    (khoá theo `orgId` trong bộ nhớ, luôn nhả ở `ensure`).

Thứ tự trong một lượt: (1) đọc bảng qua `SchemaLookup.listTables`, dashboard của tổ chức, mọi metric (`listAll`);
(2) ứng viên widget + measure; ứng viên trùng khoá giữa hai nguồn gộp thành một (nguồn `scan_widget` thắng, bằng chứng
gộp `measure`); (3) với mỗi ứng viên: có metric (mọi trạng thái) mà một trong các định nghĩa draft/published/pending
có cùng `CandidateKey` → chỉ cập nhật `evidence` (không đổi `updatedBy`, `updatedAt`, `userModified`); không có → tạo
nháp: `name` = tên gợi ý, trùng thì `_2`, `_3`…; `direction = "neutral"`, `description = ""`, `synonyms = Seq.empty`,
`format = None`, `draftDefinition = Some(định nghĩa)`, `updatedBy = user`; (4) tỷ lệ từ measure: tạo/ghép hai thành
phần trước, rồi tỷ lệ `RatioDefinition(numId, denId)` theo cùng luật trùng (so `CandidateKey` của `RatioDefinition`);
(5) metric `source == "scan_widget"` không khớp ứng viên nào → `evidence` thành `widgetCount = 0`, `widgetIds` và `dashboardIds` rỗng (giữ `measure`);
(6) `refreshHealth` cho mọi metric (đếm `broken` mới và `recovered`); (7) `CardinalityInferrer.infer`.
Ghi trực tiếp qua `MetricRepository` (không qua `MetricService.create`, vì scan không phải "người sửa"), nhưng mọi
định nghĩa vẫn qua `MetricValidator.validate` trước khi ghi; không hợp lệ thì bỏ ứng viên.

- [ ] **Step 1: Viết test thất bại** (`InMemoryMetricRepository`, `InMemorySchemaLookup`, dashboard trong bộ nhớ qua
  một `DashboardRepository` giả hoặc `MockDashboardService`/repository test sẵn có, `CardinalityInferrer` giả trả `0`):
  - lượt 1 trên dữ liệu Task 4 + một measure → `created` đúng số ứng viên, mọi metric mới `draft`, `userModified == false`,
    `source` đúng, bằng chứng đúng.
  - lượt 2 không đổi dữ liệu → `created == 0`, `evidenceUpdated` = số ứng viên, không có metric mới (Review Focus 1).
  - metric `manual`, `userModified = true`, tên `doanh_thu`, mô tả "x", cùng định nghĩa với một nhóm widget → sau scan:
    tên, mô tả, định nghĩa, `updatedAt` giữ nguyên; `evidence.widgetCount` = số widget của nhóm (Review Focus 2).
  - tên gợi ý trùng một metric khác định nghĩa → metric mới tên `..._2`.
  - xoá widget khỏi dashboard rồi scan → metric `scan_widget` tương ứng có `widgetCount == 0`, không bị xoá.
  - bảng mất → `broken == 1`; bảng quay lại, scan → `recovered == 1`.
  - hai lượt `scan` cùng lúc cho một tổ chức → lượt thứ hai `BadRequestError`; sau khi lượt đầu xong, scan lại chạy được.
- [ ] **Step 2: Chạy** `mvn -q test -Dsuites=co.datainsider.semantic.scan.MetricScanServiceTest` → FAIL.
- [ ] **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Scan widgets and measures into draft metrics`.

### Task 8: Kích hoạt scan

**Files:**
- Create: `server/src/main/scala/co/datainsider/schema/service/SchemaRefreshListener.scala`
- Create: `server/src/main/scala/co/datainsider/semantic/scan/SemanticSchemaRefreshListener.scala`
- Modify: `RefreshSchemaService.scala`, `RefreshSchemaModule.scala`, `SemanticController.scala`, `SemanticModule.scala`,
  test bindings
- Test: `server/src/test/scala/co/datainsider/semantic/controller/SemanticControllerTest.scala`,
  `server/src/test/scala/co/datainsider/semantic/scan/SemanticSchemaRefreshListenerTest.scala`

**Interfaces:**
- Consumes: Task 7.
- Produces:
  - `trait SchemaRefreshListener { def onRefreshed(orgId: Long): Future[Unit] }` trong package `schema` (để `schema`
    không phụ thuộc `semantic`); `object NoopSchemaRefreshListener`.
  - `RefreshSchemaServiceImpl` nhận thêm tham số **cuối** `listener: SchemaRefreshListener = NoopSchemaRefreshListener`
    và gọi `listener.onRefreshed(orgId)` sau khi `refreshSchemaWorker.run` xong **thành công**, không chờ kết quả,
    lỗi chỉ log.
  - `SemanticSchemaRefreshListener(scan: MetricScanService)` gọi `scan(orgId, "system")`; lỗi "already running" bị bỏ qua.
  - `POST /semantic/metrics/scan` (admin) → `200` với `ScanReport`.

- [ ] **Step 1: Viết test thất bại**:
  - `SemanticControllerTest`: admin `POST /semantic/metrics/scan` → 200, body có `created`, `evidence_updated`;
    thành viên thường → 403.
  - `SemanticSchemaRefreshListenerTest`: listener gọi `scan` đúng `orgId` với user `"system"`; scan ném
    "already running" → `onRefreshed` vẫn thành công.
  - `RefreshSchemaService` (unit, worker giả): worker chạy xong → listener nhận đúng `orgId`; worker ném → listener
    không được gọi.
- [ ] **Step 2: Chạy** ba suite → FAIL.
- [ ] **Step 3: Viết**; trong `RefreshSchemaModule` provider nhận `SchemaRefreshListener` từ injector; `SemanticModule`
  bind `SchemaRefreshListener` → `SemanticSchemaRefreshListener`. Kiểm tra mọi nơi dựng `RefreshSchemaServiceImpl`
  (kể cả test module) còn biên dịch.
- [ ] **Step 4: Chạy lại** ba suite, `SemanticControllerTest` cũ và test của refresh schema đang có → PASS.
- [ ] **Step 5: Commit** — `Run the metric scan on demand and after schema refreshes`.

### Task 9: Metadata semantic của cột

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/repository/ColumnSemanticRepository.scala`
- Create: `server/src/main/scala/co/datainsider/semantic/service/ColumnSemanticService.scala`
- Modify: `SchemaManager.scala`, ba file conf, `SemanticCatalogService.scala`, `SemanticController.scala`,
  `SemanticModule.scala`, test bindings
- Test: `server/src/test/scala/co/datainsider/semantic/repository/ColumnSemanticRepositoryTest.scala`,
  `SemanticControllerTest.scala`

**Interfaces:**
- Produces:
  - `case class ColumnSemantic(orgId: Long, dbName: String, tblName: String, columnName: String, displayName: Option[String], description: Option[String], synonyms: Seq[String], hidden: Boolean, updatedBy: String, updatedAt: Long)`
  - `trait ColumnSemanticRepository { def list(orgId: Long, dbName: String, tblName: Option[String]): Future[Seq[ColumnSemantic]]; def upsert(items: Seq[ColumnSemantic]): Future[Boolean] }`
  - Bảng MySQL `column_semantic` (khoá chính `(org_id, db_name, tbl_name, column_name)`, `synonyms` JSON TEXT,
    utf8mb4), tên bảng ở `database_schema.table.column_semantic.name` trong ba file conf.
  - `GET /semantic/columns?db_name=&tbl_name=` (đăng nhập), `PUT /semantic/columns` body
    `{ "columns": [ColumnSemantic không có org_id/updated_*] }` (admin) — org lấy từ người gọi.
  - Catalog: cột `hidden` bị loại; `display_name`, `description` lấy từ metadata nếu có, thêm `synonyms`.

- [ ] **Step 1: Viết test thất bại**:
  - repository: `upsert` hai lần cùng khoá → một dòng, giá trị lần hai; `list` theo `db`/`tbl`; không lẫn tổ chức.
  - controller: admin `PUT` rồi `GET` → trả đúng; thành viên `PUT` → 403; catalog không còn cột `hidden`, cột có
    `display_name` mới.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** cùng toàn bộ suite semantic → PASS.
- [ ] **Step 5: Commit** — `Store semantic metadata for columns and apply it to the catalog`.
