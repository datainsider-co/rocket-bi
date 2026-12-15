# Semantic layer — Phần 1: server lõi — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Server RocketBI có thực thể Metric (có phiên bản, duyệt bởi admin), widget tham chiếu được metric, và API
`/semantic/*` để quản lý, liệt kê và truy vấn metric.

**Architecture:** Package mới `co.datainsider.semantic`. Metric lưu MySQL. Mỗi metric được biên dịch thành **một biểu
thức SQL tổng hợp** (`SUM(CASE WHEN <filter> THEN <measure> END)`) rồi đưa vào query DSL dưới dạng
`SelectExpression(ExpressionField(...))` — đúng con đường measure (`expressionColumns`) đang dùng, nên chạy trên mọi
engine và giữ nguyên RLS/relationship. Widget lưu `MetricFunction(metricId)`; `QueryServiceImpl` mở rộng nó trước khi
dựng query.

**Tech Stack:** Scala 2.12, Finatra 20.5, Guice, JdbcClient (MySQL), Jackson (`Serializer`), ScalaTest
(`IntegrationTest`, `FeatureTest`, testcontainers qua `TestContainerModule`).

**Spec:** `docs/superpowers/specs/2026-12-14-semantic-layer-design.md`

## Phạm vi và các phần sau

Spec gồm ba hệ con; mỗi phần một kế hoạch, mỗi phần chạy và kiểm thử được riêng:

1. **Phần 1 (kế hoạch này):** mô hình, lưu trữ, phiên bản, quyền, biên dịch, liên kết widget, cardinality của
   relationship, API.
2. **Phần 2:** scan sinh nháp (từ widget, từ measure), kiểm tra `broken`, suy ra cardinality, `column_semantic`, nút
   "Quét lại".
3. **Phần 3:** web-v2 — trang Metrics, chart builder chọn metric.

## Global Constraints

- Chỉ **admin của tổ chức** được tạo, sửa, xoá, duyệt, huỷ bản chờ, sửa cardinality: filter
  `permissionFilter.requireAllRoles(Roles.ADMIN.toString)` (`caas/user_profile/domain/profile/Roles.scala`).
- API đọc và truy vấn: chỉ cần đăng nhập; truy vấn chạy bằng quyền của người gọi qua `QueryServiceImpl` (RLS giữ nguyên).
- Thêm API mới, **không đổi** request/response của API cũ.
- `aggregation` ∈ `SUM`, `COUNT`, `COUNT_DISTINCT`, `AVG`, `MIN`, `MAX`. `type` ∈ `simple`, `ratio`.
- `status` ∈ `draft`, `certified`, `broken`. `direction` ∈ `up_is_good`, `down_is_good`, `neutral`.
- Target `grain` ∈ `day`, `week`, `month`, `quarter`, `year`.
- Measure là cây biểu thức (cột, hằng số, `+ - * /`) trên **một** bảng gốc; không nhận SQL tự do.
- Filter của metric chỉ gồm `Equal`, `NotEqual`, `GreaterThan`, `GreaterThanOrEqual`, `LessThan`, `LessThanOrEqual`,
  `In`, `NotIn`, `Null`, `NotNull`, `Between`, `And`, `Or` trên `TableField` của bảng gốc.
- Dimension chỉ đi qua relationship **cấp tổ chức** (`RelationshipService.getGlobal`) theo hướng `many_to_one`.
- SQL sinh ra chỉ dùng cú pháp chung của 6 engine (`CASE WHEN`, `NULLIF`, `SUM/COUNT/AVG/MIN/MAX`, `COUNT(DISTINCT …)`).
- Mã metric: `name` khớp `^[a-z][a-z0-9_]{0,62}$`, duy nhất trong tổ chức.
- Commit theo skill `/commit` của repo: không có dòng `Co-Authored-By`.

## Review Focus

1. Widget tham chiếu metric đã bị xoá → widget trả lỗi nêu tên/id metric, không phải lỗi SQL hay 500 trống (Task 6).
2. Giá trị filter chứa dấu nháy (`O'Brien`) → được escape, không vỡ SQL và không chèn được SQL (Task 2).
3. Metric `ratio` có mẫu số bằng 0 → trả `null`, không lỗi chia cho 0 (Task 2).
4. Sửa định nghĩa metric `certified` rồi truy vấn → vẫn ra số của `published_version` cho tới khi duyệt (Task 5, Task 6).
5. Người không phải admin gọi API ghi → 403 (Task 9).

---

## File Structure

```
server/src/main/scala/co/datainsider/semantic/
  domain/Metric.scala              # Metric, MetricVersion, MetricDefinition, MeasureExpr, MetricTarget, enums
  domain/MetricValidator.scala     # kiểm tra định nghĩa (pure)
  compiler/MetricSqlRenderer.scala # định nghĩa → SQL tổng hợp (pure)
  compiler/MetricExpander.scala    # MetricFunction trong ChartSetting → SelectExpression
  compiler/DimensionResolver.scala # dimension hợp lệ cho metric (many_to_one)
  repository/MetricRepository.scala
  service/MetricService.scala      # CRUD, phiên bản, duyệt
  service/MetricUsageFinder.scala  # widget nào dùng metric
  service/SemanticQueryService.scala
  controller/SemanticController.scala
  controller/request/*.scala
  module/SemanticModule.scala
server/src/main/scala/co/datainsider/bi/domain/query/Function.scala  # + MetricFunction
server/src/main/scala/co/datainsider/bi/domain/Relationship.scala    # + cardinality
server/src/main/scala/co/datainsider/bi/service/QueryService.scala   # gọi MetricExpander
server/src/main/scala/co/datainsider/bi/repository/SchemaManager.scala # + 3 bảng
server/conf/{local,development,production}.conf                       # tên bảng
server/src/test/scala/co/datainsider/semantic/...                     # test cạnh từng phần
```

Lệnh chạy một suite: `cd server && mvn -q test -Dsuites=<FQCN>` (test tích hợp cần Docker cho testcontainers).

---

### Task 1: Mô hình và kiểm tra định nghĩa

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/domain/Metric.scala`
- Create: `server/src/main/scala/co/datainsider/semantic/domain/MetricValidator.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/domain/MetricValidatorTest.scala`

**Interfaces:**
- Produces:
  - `sealed trait MeasureExpr`; `case class ColumnRef(column: String)`, `case class NumberLit(value: BigDecimal)`,
    `case class BinaryOp(op: String /* + - * / */, left: MeasureExpr, right: MeasureExpr)`. JSON `class_name`:
    `column`, `number`, `binary`.
  - `sealed trait MetricDefinition`;
    `case class SimpleDefinition(dbName: String, tblName: String, measure: MeasureExpr, aggregation: String, filters: Seq[Condition], timeField: Option[String])`;
    `case class RatioDefinition(numeratorId: Long, denominatorId: Long)`. JSON `class_name`: `simple`, `ratio`.
  - `case class MetricTarget(grain: String, value: Double, validFrom: Option[String], validTo: Option[String])`
  - `case class MetricVersion(id: Long, metricId: Long, definition: MetricDefinition, createdBy: String, createdAt: Long)`
  - `case class Metric(id: Long, orgId: Long, name: String, displayName: String, description: String, synonyms: Seq[String], format: Option[String], direction: String, status: String, publishedVersionId: Option[Long], pendingVersionId: Option[Long], draftDefinition: Option[MetricDefinition], targets: Seq[MetricTarget], source: String, userModified: Boolean, certifiedBy: Option[String], certifiedAt: Option[Long], updatedBy: String, updatedAt: Long)`
    — `draftDefinition` là định nghĩa hiện tại của metric chưa từng duyệt.
  - `object Aggregations { val All = Set("SUM","COUNT","COUNT_DISTINCT","AVG","MIN","MAX") }`, tương tự
    `MetricStatuses`, `Directions`, `Grains`.
  - `object MetricValidator { def validate(d: MetricDefinition, resolve: Long => Option[MetricDefinition]): Either[String, Unit]; def validateName(name: String): Either[String, Unit] }`

- [ ] **Step 1: Viết test thất bại** — `MetricValidatorTest extends FunSuite`:
  - `validateName("doanh_thu") == Right(())`; `validateName("Doanh Thu").isLeft`; `validateName("1abc").isLeft`.
  - simple với `aggregation = "MEDIAN"` → `Left` chứa `"aggregation"`.
  - simple có filter `Equal(TableField("sales","customers","region","string"), "north")` khi bảng gốc là
    `sales.orders` → `Left` chứa `"base table"`.
  - simple có filter `Like(...)` → `Left` chứa `"filter"`.
  - ratio với `resolve(numeratorId)` là `RatioDefinition` → `Left` chứa `"simple"`.
  - ratio hợp lệ (hai simple) → `Right(())`.
  - JSON round-trip: `Serializer.fromJson[MetricDefinition](Serializer.toJson(def)) == def` cho cả simple (measure
    `BinaryOp("-", ColumnRef("amount"), ColumnRef("discount"))`) và ratio.
- [ ] **Step 2: Chạy** `mvn -q test -Dsuites=co.datainsider.semantic.domain.MetricValidatorTest` → FAIL (chưa có class).
- [ ] **Step 3: Viết** các case class trên với `@JsonTypeInfo(property = "class_name")` + `@JsonSubTypes` theo kiểu
  `Field.scala`; `MetricValidator` theo Global Constraints.
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Add the metric model and its validation`.

### Task 2: Biên dịch định nghĩa thành SQL tổng hợp

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/compiler/MetricSqlRenderer.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/compiler/MetricSqlRendererTest.scala`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `case class TimeRange(from: String, to: String)` — `from` tính, `to` không tính.
  - `object MetricSqlRenderer {`
    `def renderSimple(d: SimpleDefinition, colTypes: Map[String, String], range: Option[TimeRange]): String;`
    `def renderRatio(num: SimpleDefinition, den: SimpleDefinition, colTypes: Map[String, String], range: Option[TimeRange]): String;`
    `def referencedColumns(d: SimpleDefinition): Set[String] }`
  - `colTypes`: tên cột → `ColType` của bảng gốc; quyết định có đặt nháp cho literal hay không.

- [ ] **Step 1: Viết test thất bại** (chuỗi SQL so khớp chính xác):
  - SUM, measure `amount - discount`, filter `NotEqual(status, "cancelled")`, không range →
    `SUM(CASE WHEN (status <> 'cancelled') THEN (amount - discount) END)`.
  - COUNT_DISTINCT `customer_id`, không filter, không range → `COUNT(DISTINCT customer_id)`.
  - range `TimeRange("2026-11-01","2026-12-01")`, `timeField = Some("created_at")`, không filter →
    `SUM(CASE WHEN (created_at >= '2026-11-01' AND created_at < '2026-12-01') THEN amount END)`.
  - filter + range cùng lúc → hai điều kiện nối bằng ` AND ` theo thứ tự filter rồi range.
  - `In(region, Set("a","b"))` → `region IN ('a', 'b')` (giá trị sắp xếp tăng dần để chuỗi ổn định).
  - Cột số `GreaterThan(quantity, "10")` → `quantity > 10`; giá trị không phải số trên cột số → ném
    `IllegalArgumentException`.
  - Review Focus 2: `Equal(name, "O'Brien")` → `name = 'O''Brien'`.
  - Review Focus 3: `renderRatio` → `(<num>) / NULLIF((<den>), 0)`.
  - `referencedColumns` của measure `amount - discount` + filter `status` + `timeField created_at` →
    `Set("amount","discount","status","created_at")`.
- [ ] **Step 2: Chạy** `-Dsuites=co.datainsider.semantic.compiler.MetricSqlRendererTest` → FAIL.
- [ ] **Step 3: Viết** renderer. Cột chuỗi/ngày (`ColType` không phải số) đặt trong `'…'` với `'` nhân đôi; tên cột
  kiểm tra khớp `^[A-Za-z_][A-Za-z0-9_]*$`, không khớp thì ném lỗi.
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Render metric definitions to aggregate SQL`.

### Task 3: Lưu trữ MySQL

**Files:**
- Modify: `server/src/main/scala/co/datainsider/bi/repository/SchemaManager.scala` (thêm `metric`, `metric_version`,
  `metric_target` vào `ensureSchema`, theo mẫu `ensureRlsPolicyTable`)
- Modify: `server/conf/local.conf`, `development.conf`, `production.conf` — `database_schema.table.metric.name`,
  `.metric_version.name`, `.metric_target.name`
- Create: `server/src/main/scala/co/datainsider/semantic/repository/MetricRepository.scala`
- Modify: `server/src/main/scala/co/datainsider/bi/module/TestModule.scala` (bind repo vào DB test)
- Test: `server/src/test/scala/co/datainsider/semantic/repository/MetricRepositoryTest.scala`

**Interfaces:**
- Consumes: Task 1.
- Produces: `trait MetricRepository {`
  `def create(m: Metric): Future[Long]; def get(orgId: Long, id: Long): Future[Option[Metric]];`
  `def getByName(orgId: Long, name: String): Future[Option[Metric]];`
  `def list(orgId: Long, statuses: Set[String], keyword: Option[String], from: Int, size: Int): Future[PageResult[Metric]];`
  `def update(m: Metric): Future[Boolean]; def delete(orgId: Long, id: Long): Future[Boolean];`
  `def createVersion(v: MetricVersion): Future[Long]; def getVersion(id: Long): Future[Option[MetricVersion]];`
  `def listVersions(metricId: Long): Future[Seq[MetricVersion]];`
  `def replaceTargets(metricId: Long, targets: Seq[MetricTarget]): Future[Boolean] }`
  và `class MySqlMetricRepository(client: JdbcClient, dbName: String, tblMetric: String, tblVersion: String, tblTarget: String)`.
  `keyword` khớp `name`, `display_name` hoặc bất kỳ phần tử `synonyms` (lưu JSON, so `LIKE`).
  Bảng `metric` có unique `(org_id, name)`; `definition`/`draft_definition`/`synonyms` lưu cột `TEXT` JSON.

- [ ] **Step 1: Viết test thất bại** — `MetricRepositoryTest extends IntegrationTest` (injector như
  `RlsPolicyRepositoryTest`, gọi `SchemaManager.ensureSchema()` trong `beforeAll`): tạo → get bằng id và name; tạo trùng
  name cùng org → `Future` lỗi; list lọc `Set("certified")`; list keyword `"GMV"` tìm được qua synonyms; tạo 2 version →
  `listVersions` trả đúng thứ tự `createdAt` tăng; `replaceTargets` rồi `get` thấy targets mới; delete → get `None`.
- [ ] **Step 2: Chạy** `-Dsuites=co.datainsider.semantic.repository.MetricRepositoryTest` → FAIL.
- [ ] **Step 3: Viết** schema và repo theo mẫu `MysqlRlsPolicyRepository`.
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Store metrics, versions and targets in MySQL`.

### Task 4: `MetricFunction` và tìm widget đang dùng metric

**Files:**
- Modify: `server/src/main/scala/co/datainsider/bi/domain/query/Function.scala`
- Create: `server/src/main/scala/co/datainsider/semantic/service/MetricUsageFinder.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/service/MetricUsageFinderTest.scala`

**Interfaces:**
- Produces:
  - `case class MetricFunction(metricId: Long, metricName: String, aliasName: Option[String] = None) extends Function`,
    đăng ký `new Type(value = classOf[MetricFunction], name = "metric")`; `isAggregateFunc` trả `true` cho nó.
    `metricName` dùng cho ánh xạ khi sang tổ chức khác (phần 2) và cho thông điệp lỗi.
  - `case class MetricUsage(dashboardId: Long, dashboardName: String, widgetId: Long, widgetName: String)`
  - `trait MetricUsageFinder { def find(orgId: Long, metricId: Long): Future[Seq[MetricUsage]] }`, bản cài đặt duyệt
    dashboard của org bằng `DashboardRepository.list` theo trang và tìm `"class_name":"metric"` có `metric_id` khớp trong
    JSON của widget.

- [ ] **Step 1: Viết test thất bại**: JSON round-trip của `TableColumn("Doanh thu", MetricFunction(7, "doanh_thu"))`;
  `MetricUsageFinder` với `DashboardRepository` giả có 2 dashboard, 3 widget, 2 widget dùng metric 7 → trả đúng 2
  `MetricUsage`.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Let widgets reference metrics`.

### Task 5: MetricService — CRUD, phiên bản, duyệt

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/service/MetricService.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/service/MetricServiceTest.scala` (dùng `InMemoryMetricRepository`
  viết trong thư mục test)

**Interfaces:**
- Consumes: Task 1 (`MetricValidator`), Task 3 (`MetricRepository`), Task 4 (`MetricUsageFinder`; test dùng stub).
- Produces: `trait MetricService {`
  `def create(orgId: Long, user: String, req: CreateMetricRequest): Future[Metric];`
  `def update(orgId: Long, user: String, id: Long, req: UpdateMetricRequest): Future[Metric];`
  `def certify(orgId: Long, user: String, ids: Seq[Long]): Future[Seq[Metric]];`
  `def discardPending(orgId: Long, id: Long): Future[Metric];`
  `def delete(orgId: Long, id: Long, force: Boolean): Future[Boolean];`
  `def get(orgId: Long, id: Long): Future[Metric]; def list(...): Future[PageResult[Metric]];`
  `def effectiveDefinition(orgId: Long, id: Long): Future[(Metric, MetricDefinition)] }`
  — `effectiveDefinition` = definition của `publishedVersionId` nếu có, ngược lại `draftDefinition`; metric `broken`
  → `NotFoundError`/`BadRequestError` hiện có với thông điệp chứa `name`.
  `CreateMetricRequest`/`UpdateMetricRequest` đặt ở `controller/request/` (Task 9 thêm annotation Finatra).

- [ ] **Step 1: Viết test thất bại**:
  - create → `status = "draft"`, `draftDefinition` có, `publishedVersionId = None`.
  - certify draft → tạo version, `publishedVersionId` trỏ tới nó, `draftDefinition = None`, `status = "certified"`,
    `certifiedBy = user`.
  - Review Focus 4: update definition của metric certified → `pendingVersionId` có, `publishedVersionId` không đổi,
    `status` vẫn `"certified"`, `effectiveDefinition` vẫn là bản published.
  - certify lần nữa → published = bản pending cũ, `pendingVersionId = None`.
  - update chỉ `displayName`/`targets` của metric certified → không tạo pending.
  - discardPending → `pendingVersionId = None`.
  - delete khi `MetricUsageFinder` trả 2 widget và `force = false` → lỗi chứa `"2"`; `force = true` → xoá.
  - create với definition không hợp lệ → lỗi chứa thông điệp của `MetricValidator`.
- [ ] **Step 2: Chạy** `-Dsuites=co.datainsider.semantic.service.MetricServiceTest` → FAIL.
- [ ] **Step 3: Viết** `MetricServiceImpl`.
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Add the metric service with versioning and certification`.

### Task 6: Mở rộng metric khi chạy widget

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/compiler/MetricExpander.scala`
- Modify: `server/src/main/scala/co/datainsider/bi/service/QueryService.scala` — `query(ChartRequest)`,
  `query(QueryViewAsRequest)`, `exportToFile` gọi `metricExpander.expand(orgId, request.querySetting)` trước
  `prepareQuery`.
- Modify: `TestModule.scala`, `BIServiceModule.scala` (bind)
- Test: `server/src/test/scala/co/datainsider/semantic/compiler/MetricExpanderTest.scala`,
  thêm case vào `server/src/test/scala/co/datainsider/bi/controller/QueryControllerTest.scala`

**Interfaces:**
- Consumes: Task 2, Task 4 (`MetricFunction`), Task 5 (`effectiveDefinition`), `SchemaClientService` để lấy `ColType` của cột bảng gốc.
- Produces: `trait MetricExpander { def expand(orgId: Long, setting: ChartSetting): Future[ChartSetting] }`.
  Duyệt cây JSON của `setting` (`Serializer.toNode`), thay mọi node `class_name = "metric"` bằng JSON của
  `SelectExpression(ExpressionField(expression = <sql>, dbName, tblName, fieldName = "metric_" + name, fieldType = ColType.Double), aliasName)`
  rồi deserialize lại `ChartSetting`. Ratio khác bảng gốc → lỗi "ratio across tables is only supported in
  /semantic/query". Setting không chứa metric → trả nguyên object, không round-trip JSON.

- [ ] **Step 1: Viết test thất bại**:
  - `TableChartSetting` có `GroupBy(region)` và `MetricFunction(1,"doanh_thu")` → kết quả có `SelectExpression` với
    `field.expression` đúng chuỗi của `MetricSqlRenderer`, `GroupBy` giữ nguyên.
  - Review Focus 1: metric id không tồn tại → lỗi có `"doanh_thu"` (lấy từ `metricName`), không phải NPE.
  - Review Focus 4: metric có pending → dùng SQL của bản published.
  - `QueryControllerTest`: tạo metric SUM trên bảng test có sẵn của suite, certify, gọi `/chart/query` với
    `NumberChartSetting(TableColumn("v", MetricFunction(id, name)))` → giá trị bằng `SUM` tính tay trên cùng dữ liệu.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** cả `MetricExpanderTest` và
  `QueryControllerTest` → PASS.
- [ ] **Step 5: Commit** — `Expand metric references when querying charts`.

### Task 7: Cardinality của relationship và dimension hợp lệ

**Files:**
- Modify: `server/src/main/scala/co/datainsider/bi/domain/Relationship.scala` — thêm
  `cardinality: Option[String] = None` vào `Relationship` (giá trị `many_to_one`, `one_to_many`, `one_to_one`,
  `many_to_many`; hướng tính từ `firstView` sang `secondView`). JSON cũ không có trường vẫn đọc được.
- Create: `server/src/main/scala/co/datainsider/semantic/compiler/DimensionResolver.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/compiler/DimensionResolverTest.scala`

**Interfaces:**
- Produces: `case class DimensionRef(dbName: String, tblName: String, column: String)`;
  `object DimensionResolver { def reachableTables(base: (String, String), info: RelationshipInfo): Set[(String, String)] }`
  — bảng gốc cộng các bảng đi tới được qua cạnh `many_to_one` (hoặc `one_to_many` đi ngược), `one_to_one` hai chiều;
  cạnh `None` hoặc `many_to_many` bị bỏ qua.

- [ ] **Step 1: Viết test thất bại**: orders→customers `many_to_one`, customers→regions `many_to_one` → từ orders tới
  được cả ba; customers→orders `one_to_many` được hiểu là orders→customers; orders→items `one_to_many` → items **không**
  tới được; cạnh không có cardinality → bỏ qua; JSON `RelationshipInfo` cũ (không có `cardinality`) đọc được.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Add relationship cardinality and resolve metric dimensions`.

### Task 8: Truy vấn metric

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/service/SemanticQueryService.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/service/SemanticQueryServiceTest.scala`

**Interfaces:**
- Consumes: Task 2, 5, 6 (`MetricExpander`), 7, `QueryService.query(ChartRequest)`.
- Produces:
  - `case class DimensionRequest(field: TableField, timeGrain: Option[String])` — `timeGrain` ∈ Grains, ánh xạ sang
    `ToDate`/`ToWeek`/`ToMonth`/`ToQuarter`/`ToYear` có sẵn.
  - `case class SemanticQueryRequest(metricIds: Seq[Long], dimensions: Seq[DimensionRequest], filters: Seq[Condition], timeRange: Option[TimeRange], limit: Option[Int], @Inject request: Request = null) extends LoggedInRequest`
    (cùng kiểu `ChartRequest`, để giữ user/org cho RLS)
  - `case class SemanticQueryResponse(headers: Seq[String], records: Seq[Seq[Any]], querySetting: Option[ChartSetting])`
    — `querySetting` chỉ có khi mọi metric cùng bảng gốc (lưu thành widget được).
  - `trait SemanticQueryService { def query(req: SemanticQueryRequest): Future[SemanticQueryResponse] }` — mỗi nhóm gọi
    `QueryService.query(ChartRequest(querySetting = <setting>, request = req.request))`.
  - Cách làm: kiểm tra mỗi dimension thuộc `reachableTables` của bảng gốc mỗi metric (không → lỗi 400 nêu tên metric và
    cột); nhóm metric theo bảng gốc; mỗi nhóm dựng `TableChartSetting(GroupBy dims ++ MetricFunction…)`, gọi
    `QueryService.query`; ghép các nhóm theo bộ giá trị dimension (outer join, ô thiếu = `null`); ratio khác bảng gốc
    tính sau khi ghép: tử / mẫu, mẫu `0` hoặc `null` → `null`. `timeRange` được đưa vào renderer của từng metric.
- [ ] **Step 1: Viết test thất bại** (test tích hợp trên dữ liệu test, hai bảng sự kiện `orders` và `visits` cùng nối
  `customers` many-to-one): một metric theo `region`; hai metric cùng bảng → một truy vấn, có `querySetting`; hai metric
  khác bảng → ghép theo `region`, `querySetting = None`, vùng chỉ có ở một bảng vẫn xuất hiện với `null`; ratio khác
  bảng ra đúng tỷ lệ; dimension ở bảng `one_to_many` → lỗi chứa tên metric.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Query metrics by dimensions and time range`.

### Task 9: API `/semantic/*`, quyền và module

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/controller/SemanticController.scala`
- Create: `server/src/main/scala/co/datainsider/semantic/controller/request/*.scala`
- Create: `server/src/main/scala/co/datainsider/semantic/module/SemanticModule.scala`
- Modify: `server/src/main/scala/co/datainsider/bi/Server.scala` (`.add[LicenseFilter, SemanticController]`, thêm
  `SemanticModule` vào modules), `TestServer` tương ứng
- Test: `server/src/test/scala/co/datainsider/semantic/controller/SemanticControllerTest.scala` (`FeatureTest`)

**Interfaces:**
- Consumes: Task 4, 5, 7, 8.
- Produces (body/response JSON snake_case qua `Serializer` như các controller khác):

| Route | Quyền | Gọi |
|---|---|---|
| `GET /semantic/metrics?status=&keyword=&from=&size=` | đăng nhập | `MetricService.list` |
| `GET /semantic/metrics/:id` | đăng nhập | `get` + `listVersions` |
| `POST /semantic/metrics` | admin | `create` |
| `PUT /semantic/metrics/:id` | admin | `update` |
| `DELETE /semantic/metrics/:id?force=` | admin | `delete` |
| `POST /semantic/metrics/certify` body `{ids}` | admin | `certify` |
| `POST /semantic/metrics/:id/discard_pending` | admin | `discardPending` |
| `GET /semantic/metrics/:id/usage` | đăng nhập | `MetricUsageFinder.find` |
| `GET /semantic/catalog` | đăng nhập | metric `certified` + với mỗi metric: các bảng tới được và cột của chúng (tên, kiểu, mô tả từ schema) |
| `POST /semantic/query` | đăng nhập | `SemanticQueryService.query` |
| `PUT /semantic/relationships/cardinality` body `{relationships}` | admin | ghi `cardinality` vào relationship global qua `RelationshipService.createOrUpdateGlobal` |

- [ ] **Step 1: Viết test thất bại**: luồng admin create → certify → `GET /semantic/catalog` có metric; Review Focus 5:
  user không phải admin gọi `POST`, `PUT`, `DELETE`, `certify` → 403; user thường `GET /semantic/catalog` → 200 và
  không chứa metric `draft`; `POST /semantic/query` → 200 với `headers` đúng tên dimension + metric.
- [ ] **Step 2: Chạy** `-Dsuites=co.datainsider.semantic.controller.SemanticControllerTest` → FAIL.
- [ ] **Step 3: Viết** controller, request, module, đăng ký route.
- [ ] **Step 4: Chạy lại** → PASS; chạy thêm `QueryControllerTest`, `RlsPolicyControllerTest`,
  `RelationshipControllerTest` → PASS (không phá API cũ).
- [ ] **Step 5: Commit** — `Expose the semantic layer API`.
