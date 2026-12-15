# Semantic layer — Phần 3a: trang Metrics — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin xem, tạo, sửa (gõ công thức), xem trước, duyệt, quét lại và xoá metric trên trang Metrics của web-v2;
người dùng khác xem danh mục.

**Architecture:** Server thêm 5 thay đổi nhỏ trong `co.datainsider.semantic` (đọc công thức có vị trí lỗi, xem trước
một định nghĩa chưa lưu, sắp xếp danh sách theo số widget, danh sách có kèm định nghĩa, liệt kê metric tỷ lệ dùng một
metric). web-v2 thêm module `core/semantic` (entity deneric2 + `SemanticService` qua DI) và trang
`features/data-warehouse/metrics/` (danh sách, chi tiết, form) theo kiểu utils thuần → hook → view → container. Bản chờ
duyệt được xem trước bằng cách gửi định nghĩa của nó vào `/semantic/preview` (chọn cách này thay vì thêm `version`
vào `/semantic/query`: một API cho cả hai việc).

**Tech Stack:** Server: Scala 2.12, Finatra 20.5, Guice, ScalaTest (`FunSuite`, `IntegrationTest`, `FeatureTest`,
testcontainers). web-v2: React 19, TypeScript 7, React Router 8 (data mode), TanStack Query, react-hook-form + zod,
antd 6, Highcharts, deneric2, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-15-semantic-layer-metrics-page-design.md` (dựng trên
`docs/superpowers/specs/2026-12-14-semantic-layer-design.md`).

## Global Constraints

- Chỉ admin tổ chức (role id `11`, `Roles.ADMIN`) gọi được API ghi; server dùng `permissionFilter.requireAllRoles(Roles.ADMIN.toString)`.
  Client coi là admin ⇔ `userInfo.roles` chứa `11`; người khác không thấy nút ghi và không thấy ô chọn.
- Thêm API, không đổi API có trước dự án semantic. API `/semantic/*` chỉ được **thêm trường**, không đổi/bỏ trường.
- Chỉ server đọc công thức (`MeasureParser`); web-v2 không có bộ đọc công thức.
- web-v2: không thư viện state ngoài; dữ liệu server qua TanStack Query; ánh xạ snake_case ↔ camelCase **từng trường**
  trong schema deneric2, không bao giờ toàn cục; form dùng react-hook-form + zod, schema trong `*.utils.ts` có test;
  test cạnh code; theo skill `react-clean-code`. Không sửa `../web/`.
- Chữ trên giao diện bằng tiếng Anh như phần còn lại của web-v2 (sketch tiếng Việt trong spec chỉ để mô tả).
- `format` của metric: `number` | `percent` (giá trị 0–1, hiện ×100 kèm `%`) | `currency:<mã ISO>`; không có = `number`.
- Giá trị thử = tháng trọn gần nhất theo giờ trình duyệt: `from = YYYY-MM-01` của tháng trước, `to = YYYY-MM-01` của
  tháng này (`to` loại trừ).
- Hai con số widget không bao giờ gộp: **widgets with the same formula** = `evidence.widget_count`; **linked widgets** =
  `GET /semantic/metrics/:id/usage`.
- Mã metric khớp `^[a-z][a-z0-9_]{0,62}$`.
- Trước khi coi web-v2 xong: `pnpm typecheck`, `pnpm lint`, `pnpm test:run`, `pnpm build` (trong `web-v2/`).
- Commit theo skill `/commit` của repo: không có dòng `Co-Authored-By` hay dòng ghi công nào.

## Review Focus

1. Công thức dùng cột có tên không phải ASCII hoặc cột không có trong bảng gốc → lỗi 400 nêu tên cột và vị trí, hiện
   dưới ô công thức; không 500 (Task 1).
2. Xem trước một định nghĩa trên bảng không tồn tại hoặc thiếu quyền → khung xem trước hiện thông báo lỗi của server, form
   vẫn dùng được (Task 2, Task 9).
3. Metric (hoặc thành phần của tỷ lệ) không có cột thời gian → ô giá trị thử hiện `—` kèm lý do, **không gửi** truy vấn;
   các dòng khác vẫn có số (Task 7).
4. Duyệt một lô mà một metric hỏng → server từ chối cả lô; danh sách hiện thông báo của server và **giữ** lựa chọn
   (Task 7).
5. Rời form khi có thay đổi chưa lưu (bấm menu, nút Back) → hỏi xác nhận; lưu xong thì rời không hỏi (Task 9).

---

## File Structure

```
server/src/main/scala/co/datainsider/semantic/
  scan/MeasureParser.scala                 # + parseArithmeticDetailed (lý do + vị trí)
  service/MeasureCheckService.scala        # mới: đọc công thức + kiểm tra cột của bảng gốc
  service/MetricService.scala              # + validate (public), listItems, ratiosUsing (public)
  service/SemanticQueryService.scala       # tách planning theo resolver; + preview
  compiler/MetricExpander.scala            # + toFunction theo (metric, definition)
  repository/MetricRepository.scala        # + sort
  controller/SemanticController.scala      # + 3 route; list trả MetricListItem
  controller/request/*.scala               # + ParseMeasureRequest, SemanticPreviewRequest, sort
  module/SemanticModule.scala              # binding MeasureCheckService
web-v2/src/core/semantic/
  Metric.ts  MetricDefinition.ts  SemanticResults.ts     # entity deneric2
  SemanticService.ts  SemanticModule.ts                  # HTTP + DI
web-v2/src/features/data-warehouse/metrics/
  metrics.utils.ts                 # thuần: tóm tắt, kỳ thời gian, định dạng số, mã, quyền, filter
  metricsQueries.ts                # query keys + queryOptions
  list/        MetricsPage.tsx MetricsListView.tsx MetricRowValue.tsx useMetricsList.ts
  detail/      MetricDetailPage.tsx MetricDetailView.tsx DeleteMetricDialog.tsx useMetricDetail.ts
  form/        MetricFormPage.tsx MetricFormView.tsx metricForm.utils.ts useMeasureCheck.ts MetricFilterField.tsx
  preview/     MetricPreviewPanel.tsx useMetricPreview.ts
web-v2/src/app/router.tsx  web-v2/src/app/di/appModules.ts  web-v2/src/app/layout/header/header.utils.ts
web-v2/src/features/data-warehouse/warehouse.utils.ts   web-v2/docs/DATA_WAREHOUSE.md
```

Server: chạy một suite bằng `cd server && mvn -q test -Dsuites=<FQCN>` (test tích hợp cần Docker).
web-v2: chạy một file bằng `cd web-v2 && pnpm vitest run <path>`.

---

### Task 1: Server — đọc công thức có lỗi chi tiết

**Files:**
- Modify: `server/src/main/scala/co/datainsider/semantic/scan/MeasureParser.scala`
- Create: `server/src/main/scala/co/datainsider/semantic/service/MeasureCheckService.scala`
- Modify: `controller/SemanticController.scala`, `controller/request/MetricRequests.scala`, `module/SemanticModule.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/scan/MeasureParserTest.scala`,
  `server/src/test/scala/co/datainsider/semantic/service/MeasureCheckServiceTest.scala`,
  `server/src/test/scala/co/datainsider/semantic/controller/SemanticControllerTest.scala`

**Interfaces:**
- Consumes: `SchemaLookup.getTable(orgId, db, tbl): Future[Option[TableSchema]]`, `MetricSqlRenderer` (kiểm tra tên cột
  viết được), `MeasureExpr`.
- Produces:
  - `case class ParseFailure(message: String, position: Int)` (vị trí 0-based trong chuỗi)
  - `MeasureParser.parseArithmeticDetailed(sql: String): Either[ParseFailure, MeasureExpr]`; `parseArithmetic` giữ
    nguyên hành vi (= `parseArithmeticDetailed(sql).toOption`).
  - `trait MeasureCheckService { def check(orgId: Long, dbName: String, tblName: String, expression: String): Future[MeasureExpr] }`
    — `BadRequestError` khi đọc lỗi, bảng không có, hoặc cột không có trong bảng.
  - Route `POST /semantic/measures/parse` (đăng nhập), body `{ "db_name", "tbl_name", "expression" }` → `200 { "measure": <MeasureExpr> }`;
    lỗi → `400` với body lỗi chuẩn của server, `message` dạng `"<lý do> at position <n>"`.

- [ ] **Step 1: Viết test thất bại** — trong `MeasureParserTest`:
  - `parseArithmeticDetailed("amount - discount")` → `Right(BinaryOp("-", ColumnRef("amount"), ColumnRef("discount")))`.
  - `parseArithmeticDetailed("amount -")` → `Left(ParseFailure(_, 8))` (hết chuỗi).
  - `parseArithmeticDetailed("amount $ 2")` → `Left(ParseFailure(_, 7))`.
  - `parseArithmeticDetailed("số_tiền + 1")` → `Left` với `position == 0`.
  - `parseArithmeticDetailed("(a + b")` → `Left`; mọi ca cũ của `parseArithmetic` vẫn PASS.
  - `MeasureCheckServiceTest` (dùng `InMemorySchemaLookup`): bảng `sales.orders(amount, discount)`:
    `check(1, "sales", "orders", "amount - discount")` trả cây; `"amount - cost"` → `BadRequestError` chứa `cost`;
    bảng `sales.nope` → `BadRequestError` chứa `sales.nope`.
  - `SemanticControllerTest`: người dùng thường gọi `/semantic/measures/parse` → 200 với `"class_name":"binary"`;
    biểu thức lỗi → 400 có `position`.
- [ ] **Step 2: Chạy** ba suite → FAIL.
- [ ] **Step 3: Viết** — tokenizer ghi vị trí bắt đầu của mỗi token; parser báo lỗi ở token đầu tiên không khớp (hết
  chuỗi = `sql.length`). Không đổi ngữ pháp. `MeasureCheckServiceImpl(schema: SchemaLookup)`; kiểm tra mọi `ColumnRef`
  có trong `TableSchema.columns`.
- [ ] **Step 4: Chạy lại** ba suite và `MeasureMetricHarvesterTest`, `MetricScanServiceTest` → PASS.
- [ ] **Step 5: Commit** (`/commit`).

### Task 2: Server — xem trước định nghĩa chưa lưu

**Files:**
- Modify: `compiler/MetricExpander.scala`, `service/SemanticQueryService.scala`, `service/MetricService.scala`,
  `controller/SemanticController.scala`, `controller/request/SemanticQueryRequest.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/service/SemanticQueryServiceTest.scala`,
  `.../compiler/MetricExpanderTest.scala`, `.../controller/SemanticControllerTest.scala`

**Interfaces:**
- Consumes: `MetricService.effectiveDefinition`, `TimeRange`, `DimensionRequest`.
- Produces:
  - `MetricExpander.toFunction(orgId: Long, metric: Metric, definition: MetricDefinition, aliasName: Option[String], range: Option[TimeRange]): Future[SelectExpression]`;
    bản cũ theo `MetricFunction` gọi bản này.
  - `MetricService.validate(orgId: Long, definition: MetricDefinition): Future[Unit]` (công khai lại
    `validateDefinition` với `selfId = None`).
  - `case class SemanticPreviewRequest(definition: MetricDefinition, dimensions: Seq[DimensionRequest] = Nil, timeRange: Option[TimeRange] = None, limit: Option[Int] = None, @Inject request: Request = null) extends LoggedInRequest`
  - `SemanticQueryService.preview(req: SemanticPreviewRequest): Future[SemanticQueryResponse]` — cột kết quả tên
    `"preview"`, `querySetting = None`.
  - Route `POST /semantic/preview` (**admin**).

- [ ] **Step 1: Viết test thất bại**:
  - `SemanticQueryServiceTest`: `preview` một `SimpleDefinition` SUM trên bảng test, có `time_range` tháng 2024-01 → một
    dòng `Seq(<tổng tháng 1>)`, `headers == Seq("preview")`; cùng định nghĩa đã lưu và duyệt rồi gọi `query` → cùng số.
  - `preview` một `RatioDefinition(numId, denId)` của hai metric đã có → bằng `query` của metric tỷ lệ tương đương.
  - `preview` định nghĩa trên bảng không có → `BadRequestError`; định nghĩa không có `time_field` kèm `time_range` →
    `BadRequestError` chứa `has no time field`.
  - `preview` với dimension `{field: orders.created_at, time_grain: "month"}` → mỗi tháng một dòng, xếp tăng dần.
  - `SemanticControllerTest`: người dùng thường gọi `/semantic/preview` → 403.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Viết** — `plan` của `SemanticQueryServiceImpl` nhận một resolver
  `resolve: Long => Future[(Metric, MetricDefinition)]` thay vì gọi thẳng `metricService.effectiveDefinition`;
  `QueryColumn` mang thêm `definition`; `queryGroup` gọi `toFunction` mới theo `(metric, definition)`. `query` dùng
  resolver mặc định; `preview` dùng metric tạm `id = 0, name = "preview"` cho định nghĩa truyền vào (gọi
  `metricService.validate` trước) và resolver mặc định cho thành phần tỷ lệ. Mọi test cũ của `query` giữ nguyên.
- [ ] **Step 4: Chạy lại** `SemanticQueryServiceTest`, `MetricExpanderTest`, `SemanticControllerTest`,
  `QueryControllerTest` → PASS.
- [ ] **Step 5: Commit**.

### Task 3: Server — danh sách có định nghĩa, sắp theo số widget, metric tỷ lệ dùng metric

**Files:**
- Modify: `repository/MetricRepository.scala`, `service/MetricService.scala`, `controller/SemanticController.scala`,
  `controller/request/MetricHttpRequests.scala`
- Test: `.../repository/MetricRepositoryTest.scala`, `.../service/MetricServiceTest.scala`,
  `.../service/InMemoryMetricRepository.scala`, `.../controller/SemanticControllerTest.scala`

**Interfaces:**
- Produces:
  - `object MetricSorts { val Name = "name"; val WidgetCount = "widget_count"; val All = Set(Name, WidgetCount) }`
  - `MetricRepository.list(orgId, statuses, keyword, from, size, sort: String = MetricSorts.Name)`; `widget_count` =
    `COALESCE(CAST(JSON_EXTRACT(evidence, '$.widget_count') AS UNSIGNED), 0) DESC, name, id`.
  - `ListMetricsRequest.sort: Option[String]`; giá trị lạ → 400 `unsupported sort '<v>'`.
  - `case class MetricListItem(@JsonUnwrapped metric: Metric, definition: Option[MetricDefinition], pendingDefinition: Option[MetricDefinition])`
    (annotation đặt sao cho Jackson Scala thật sự trải phẳng — kiểm bằng test JSON bên dưới).
  - `MetricService.listItems(orgId, statuses, keyword, from, size, sort): Future[PageResult[MetricListItem]]`;
    `GET /semantic/metrics` trả kiểu này. `definition` = bản có hiệu lực (đã duyệt, ngược lại nháp); metric hỏng vẫn có
    `definition` nếu đọc được.
  - `MetricService.ratiosUsing(orgId: Long, id: Long): Future[Seq[Metric]]` (công khai hàm private sẵn có).
  - Route `GET /semantic/metrics/:id/ratios` (đăng nhập) → `Seq[Metric]`.

- [ ] **Step 1: Viết test thất bại**:
  - `MetricRepositoryTest`: ba metric với `widget_count` 3, không có evidence, 12 → `sort = widget_count` cho thứ tự 12, 3,
    rồi metric không có evidence.
  - `SemanticControllerTest`: `GET /semantic/metrics` trả JSON mà mỗi phần tử có `name` ở **cấp đầu** và có `definition`;
    metric đã duyệt rồi sửa định nghĩa có `pending_definition`; `?sort=bogus` → 400.
  - `GET /semantic/metrics/<simpleId>/ratios` khi có tỷ lệ dùng nó → danh sách chứa tỷ lệ đó; không có → `[]`.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Viết.** `listItems` tải phiên bản theo lô cho trang hiện tại (không N+1 về DB khi có thể;
  `MetricRepository` thêm `getVersions(ids: Seq[Long]): Future[Seq[MetricVersion]]` nếu cần).
- [ ] **Step 4: Chạy lại** các suite semantic → PASS.
- [ ] **Step 5: Commit**.

### Task 4: web-v2 — module `core/semantic`

**Files:**
- Create: `web-v2/src/core/semantic/MetricDefinition.ts`, `Metric.ts`, `SemanticResults.ts`, `SemanticService.ts`,
  `SemanticModule.ts`
- Modify: `web-v2/src/app/di/appModules.ts`
- Test: `web-v2/src/core/semantic/MetricDefinition.test.ts`, `Metric.test.ts`, `SemanticService.test.ts`

**Interfaces:**
- Produces (camelCase trong TS, khoá JSON của server trong ngoặc):
  - `type MeasureExpr = { kind: 'column'; column: string } | { kind: 'number'; value: number } | { kind: 'binary'; op: '+' | '-' | '*' | '/'; left: MeasureExpr; right: MeasureExpr }`
    với `measureExprOf(json: unknown): MeasureExpr | undefined`, `measureExprToJson(e: MeasureExpr): JsonObject`
    (`class_name` = `column` | `number` | `binary`).
  - `type MetricDefinition = SimpleDefinition | RatioDefinition`;
    `SimpleDefinition { kind: 'simple'; dbName; tblName; measure: MeasureExpr; aggregation: Aggregation; filters: JsonObject[]; timeField?: string }`
    (`db_name`, `tbl_name`, `measure`, `aggregation`, `filters`, `time_field`);
    `RatioDefinition { kind: 'ratio'; numeratorId: number; denominatorId: number }` (`numerator_id`, `denominator_id`);
    `definitionOf(json): MetricDefinition | undefined`, `definitionToJson(d): JsonObject`. `filters` là `Condition` của
    server, giữ nguyên JSON (không đổi khoá).
  - `type Aggregation = 'SUM' | 'COUNT' | 'COUNT_DISTINCT' | 'AVG' | 'MIN' | 'MAX'`;
    `type MetricStatus = 'draft' | 'certified' | 'broken'`; `type Direction = 'up_is_good' | 'down_is_good' | 'neutral'`.
  - `class Metric extends Deneric`: `id, name, displayName, description, synonyms: string[], format?: string, direction, status, publishedVersionId?, pendingVersionId?, targets: MetricTarget[], source, certifiedBy?, certifiedAt?, updatedBy, updatedAt, evidence?: MetricEvidence, brokenReason?`
    cộng `definition?: MetricDefinition`, `pendingDefinition?: MetricDefinition` (từ `MetricListItem`).
    `MetricTarget { grain, value, validFrom?, validTo? }`; `MetricEvidence { widgetCount, widgetIds, dashboardIds, measure? }`.
  - `MetricVersion { id, metricId, definition, createdBy, createdAt }`; `MetricDetail { metric: Metric; versions: MetricVersion[] }`.
  - `MetricUsage { dashboardId, dashboardName, widgetId, widgetName }`; `ScanReport { created, evidenceUpdated, broken, recovered, cardinalitiesInferred, skippedWidgets }`.
  - `SemanticQueryResult { headers: string[]; records: unknown[][] }`.
  - `MetricInput` (thân tạo/sửa: `name?, displayName, description, synonyms, format?, direction, definition?, targets`).
  - `interface SemanticService` + `token SemanticService`, `class HttpSemanticService(http: KyInstance)`:
    `list(params: { status?: MetricStatus; keyword?: string; from: number; size: number; sort?: 'name' | 'widget_count' }, signal?): Promise<{ total: number; data: Metric[] }>`,
    `get(id, signal?): Promise<MetricDetail>`, `create(input): Promise<Metric>`, `update(id, input: Partial<MetricInput>): Promise<Metric>`,
    `remove(id, force: boolean): Promise<void>`, `certify(ids: number[]): Promise<Metric[]>`, `discardPending(id): Promise<Metric>`,
    `scan(): Promise<ScanReport>`, `usage(id, signal?): Promise<MetricUsage[]>`, `ratiosUsing(id, signal?): Promise<Metric[]>`,
    `parseMeasure(dbName, tblName, expression, signal?): Promise<MeasureExpr>`,
    `query(req: { metricIds: number[]; timeRange?: TimeRange }, signal?): Promise<SemanticQueryResult>`,
    `preview(req: { definition: MetricDefinition; dimensions?: { field: JsonObject; timeGrain?: string }[]; timeRange?: TimeRange }, signal?): Promise<SemanticQueryResult>`.
    `TimeRange { from: string; to: string }`.

- [ ] **Step 1: Viết test thất bại** — round-trip JSON của server (khoá snake_case) cho `Metric` (kể cả `evidence`,
  `pending_definition`), `MetricDefinition` cả hai loại, `MeasureExpr` lồng nhau; `filters` giữ nguyên khoá (ví dụ
  `{"class_name":"not_equal","field":{…,"field_name":"status"},"value":"cancelled"}` ra lại y hệt).
  `SemanticService.test.ts` theo kiểu `core/relationship/RelationshipService.test.ts`: `list` gửi
  `semantic/metrics?status=draft&sort=widget_count&from=0&size=20`; `remove(5, true)` gửi `DELETE semantic/metrics/5?force=true`;
  `parseMeasure` gửi đúng body snake_case.
- [ ] **Step 2: Chạy** `pnpm vitest run src/core/semantic` → FAIL.
- [ ] **Step 3: Viết**, thêm `SemanticModule` vào `appModules` sau `RelationshipModule`.
- [ ] **Step 4: Chạy lại** → PASS; `pnpm typecheck`.
- [ ] **Step 5: Commit**.

### Task 5: web-v2 — hàm thuần của trang Metrics

**Files:**
- Create: `web-v2/src/features/data-warehouse/metrics/metrics.utils.ts`
- Test: `web-v2/src/features/data-warehouse/metrics/metrics.utils.test.ts`

**Interfaces:**
- Consumes: kiểu của Task 4; `features/data-warehouse/schema/rls/rlsFilter.utils.ts` (`describeFilter`).
- Produces:
  - `ADMIN_ROLE_ID = 11`; `isOrgAdmin(roles: readonly number[]): boolean`.
  - `formulaText(e: MeasureExpr): string` — in lại công thức, ngoặc chỉ khi cần.
  - `definitionSummary(d: MetricDefinition | undefined, metricNames: ReadonlyMap<number, string>): string`.
  - `lastFullMonth(now: Date): TimeRange & { label: string }`; `lastFullMonths(now: Date, count: number): TimeRange`.
  - `valueUnavailableReason(m: Metric, byId: ReadonlyMap<number, Metric>): string | undefined` — lý do không có giá trị
    thử (`broken`, không có định nghĩa, không có cột thời gian ở metric hoặc thành phần tỷ lệ).
  - `parseFormat(format?: string): { kind: 'number' } | { kind: 'percent' } | { kind: 'currency'; code: string }`;
    `formatMetricValue(value: number | null | undefined, format?: string): string` (dùng `Intl.NumberFormat`,
    `null`/`undefined` → `—`, mã tiền lạ → như `number`).
  - `metricNameOf(displayName: string): string` — bỏ dấu, `snake_case`, cắt 63 ký tự, chữ đầu không phải chữ cái thì
    thêm `m_`; `METRIC_NAME_PATTERN = /^[a-z][a-z0-9_]{0,62}$/`.
  - `metricFiltersOf(groups: JsonObject[]): JsonObject[]` (nhóm `and` của bộ điều kiện RLS → filter của metric: không
    nhóm → `[]`, một nhóm → `[nhóm]`, nhiều nhóm → `[{class_name:'or', conditions: nhóm}]`) và
    `filterGroupsOfMetric(filters: JsonObject[]): JsonObject[]` (ngược lại).
  - `ratioWarnings(num?: SimpleDefinition, den?: SimpleDefinition): ('different_tables' | 'no_time_field')[]`.

- [ ] **Step 1: Viết test thất bại** — các ca:
  - `isOrgAdmin([12, 11])` true, `isOrgAdmin([10])` false.
  - `formulaText` của `(amount - discount) * 2` → `"(amount - discount) * 2"`; `amount - discount * 2` không có ngoặc.
  - `definitionSummary` SUM có 1 filter → `"SUM(amount - discount) · 1 filter"`; `COUNT_DISTINCT` → `"COUNT DISTINCT(customer_id)"`;
    tỷ lệ → `"Revenue ÷ Orders"` (tên lấy từ map; thiếu thì `#<id>`).
  - `lastFullMonth(new Date(2026, 11, 15))` → `{ from: '2026-11-01', to: '2026-12-01', label: 'Nov 2026' }`;
    ngày 2027-01-03 → `2026-12-01`…`2027-01-01`. `lastFullMonths(…, 6)` cho 2026-06-01…2026-12-01.
  - `formatMetricValue(1234567.8, 'currency:VND')` có `₫`; `(0.123, 'percent')` → `"12.3%"`; `(null)` → `"—"`;
    `'currency:XYZ1'` → như số.
  - `metricNameOf('Doanh thu thuần')` → `'doanh_thu_thuan'`; `'2024 Revenue'` → `'m_2024_revenue'`.
  - `metricFiltersOf` / `filterGroupsOfMetric` round-trip cho 0, 1, 2 nhóm.
  - `ratioWarnings` khác bảng → `['different_tables']`; thiếu `timeField` → `['no_time_field']`.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit**.

### Task 6: web-v2 — route, menu, query, cổng admin

**Files:**
- Create: `web-v2/src/features/data-warehouse/metrics/metricsQueries.ts`,
  `web-v2/src/features/data-warehouse/metrics/useIsOrgAdmin.ts`, `web-v2/src/features/data-warehouse/metrics/AdminOnly.tsx`
- Modify: `web-v2/src/app/router.tsx`, `web-v2/src/app/layout/header/header.utils.ts`,
  `web-v2/src/features/data-warehouse/warehouse.utils.ts`
- Test: `web-v2/src/features/data-warehouse/warehouseRoutes.test.tsx`, `header.utils` test hiện có

**Interfaces:**
- Produces:
  - `METRICS_PATH = '/data-warehouse/metrics'`; `metricPath(id: number)`, `metricEditPath(id: number)`,
    `NEW_METRIC_PATH = '/data-warehouse/metrics/new'` trong `warehouse.utils.ts`.
  - `metricKeys = { all: ['semantic'], list: (params) => [...], detail: (id) => [...], usage: (id) => [...], ratios: (id) => [...], value: (id, range) => [...], preview: (definitionJson, range, withSeries) => [...] }`
    và `queryOptions` tương ứng nhận `SemanticService`.
  - `useIsOrgAdmin(): boolean` (từ `useCurrentUser().data?.userInfo.roles`, chưa tải xong = `false`).
  - `<AdminOnly>{children}</AdminOnly>`: không phải admin → `ErrorState` "You don't have permission to edit metrics".
  - Route con của `WAREHOUSE_PATH`: `metrics` (MetricsPage), `metrics/new` và `metrics/:id/edit` (MetricFormPage),
    `metrics/:id` (MetricDetailPage), lazy như các trang khác. Mục header `{ key: 'metrics', label: 'Metrics', to: METRICS_PATH }`
    sau Relationship.

- [ ] **Step 1: Viết test thất bại** — `warehouseRoutes.test.tsx`: `/data-warehouse/metrics` render trang Metrics (giả
  `SemanticService` qua test module); người không phải admin vào `/data-warehouse/metrics/new` thấy thông báo không có
  quyền. Test header: menu Data Warehouse có `Metrics` sau `Relationship`.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết** (trang có thể là khung tạm, các task sau làm đầy).
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit**.

### Task 7: web-v2 — trang danh sách

**Files:**
- Create: `metrics/list/MetricsPage.tsx`, `MetricsListView.tsx`, `MetricRowValue.tsx`, `useMetricsList.ts`,
  `MetricsListView.stories.tsx`
- Test: `metrics/list/MetricsListView.test.tsx`, `metrics/list/MetricsPage.test.tsx`

**Interfaces:**
- Consumes: Task 4–6.
- Produces: `useMetricsList()` trả `{ tab, setTab, counts: Record<MetricStatus, number | undefined>, keyword, setKeyword, page, setPage, metrics, isLoading, error, selected: ReadonlySet<number>, toggle(id), certifySelected(), certifying, scan(), scanning }`.

Hành vi (theo spec, mục "Danh sách" và "Hai con số widget"):
- Tab `Draft` / `Certified` / `Broken` kèm số (`list({status, from:0, size:1}).total`); mặc định `Draft` nếu > 0, ngược lại
  `Certified`. `Draft` dùng `sort=widget_count`, tab khác `sort=name`. 20 dòng/trang; ô tìm kiếm debounce 300 ms.
- Dòng: tên hiển thị + mã mờ, `definitionSummary`, `"<n> widgets with the same formula"` (ẩn khi không có evidence),
  `<MetricRowValue>`, nhãn `Pending changes` khi có `pendingVersionId`, metric hỏng có biểu tượng cảnh báo và
  `brokenReason`. Click dòng → `metricPath(id)`.
- `<MetricRowValue metric byId>`: có `valueUnavailableReason` → `—` + tooltip lý do, không gửi truy vấn; ngược lại query
  `query({metricIds:[id], timeRange: lastFullMonth(now)})` riêng của dòng, spinner riêng; lỗi → `—` + tooltip lỗi. Hiện
  `formatMetricValue(...)` và `label` của kỳ.
- Admin: ô chọn trên dòng nháp và dòng có bản chờ; `Certify <n> selected` → `certify(ids)`; thành công: toast, bỏ chọn,
  invalidate `metricKeys.all`; lỗi: toast lỗi bằng thông báo server, **giữ** lựa chọn. `Rescan` → `scan()`, nút khoá +
  spinner; xong: toast `"Created <created> drafts, updated <evidenceUpdated>, <broken> broken, <recovered> recovered"`,
  invalidate. `+ Metric` → `NEW_METRIC_PATH`.
- Trống: Draft `"No metrics waiting for review"`; không có metric nào và là admin: `"No metrics yet — run Rescan or create one"`.

- [ ] **Step 1: Viết test thất bại** — `MetricsListView.test.tsx` (view thuần, props giả): người không phải admin không
  thấy ô chọn, `Rescan`, `+ Metric`; dòng hỏng hiện `brokenReason`; dòng không evidence không có chữ `widgets`.
  `MetricsPage.test.tsx` (service giả): metric không có time field → ô giá trị `—`, service `query` **không** được gọi cho
  nó; `certify` reject `"metric 'x' is broken…"` → toast có câu đó và ô chọn vẫn tích; tab Draft gọi `list` với
  `sort: 'widget_count'`.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit**.

### Task 8: web-v2 — trang chi tiết và xoá

**Files:**
- Create: `metrics/detail/MetricDetailPage.tsx`, `MetricDetailView.tsx`, `DeleteMetricDialog.tsx`, `useMetricDetail.ts`
- Test: `metrics/detail/MetricDetailView.test.tsx`, `metrics/detail/MetricDetailPage.test.tsx`

**Interfaces:**
- Consumes: Task 4–6. Số của bản đang chạy lấy qua `query`, số của bản chờ qua
  `preview({definition: <định nghĩa bản chờ trong versions>, timeRange: lastFullMonth(now)})` (chỉ admin).
- Produces: `useMetricDetail(id)` trả `{ detail, usage, ratios, runningValue, pendingValue, certify(), discardPending(), remove(force) }`.

Hành vi (spec, mục "Trang chi tiết", "Xoá", "Hai con số widget"):
- Đầu trang: tên, mã, trạng thái, mô tả, tên khác, định dạng, hướng, người/lúc duyệt, nguồn
  (`Scanned from widgets` / `Scanned from measures` / `Created manually`), `"<n> widgets with the same formula"`. Hỏng:
  `Alert` với `brokenReason`. Admin: `Edit` (→ `metricEditPath`), `Delete`; nháp: `Certify`.
- Khối bản chờ (chỉ admin, khi có `pendingVersionId`): hai dòng `Running` / `Pending` với tóm tắt định nghĩa và giá trị
  tháng trọn gần nhất; `Certify`, `Discard pending` (xác nhận trước).
- Tab `Definition` (định nghĩa đầy đủ; filter qua `describeFilter`), `Targets`, `Linked widgets (<n>)` (usage nhóm theo
  dashboard, link `/dashboard/<id>`; rỗng: `"No widget is linked to this metric yet"`; cộng danh sách metric tỷ lệ dùng
  metric này), `Version history` (mới nhất trên cùng, nhãn `Running` / `Pending`).
- Xoá: tải `usage` + `ratiosUsing`; rỗng → xác nhận thường, `remove(false)`; có → liệt kê widget theo dashboard và tỷ lệ,
  nút `Delete anyway` → `remove(true)`. Xoá xong → `METRICS_PATH`, invalidate.

- [ ] **Step 1: Viết test thất bại** — view: người thường không thấy khối bản chờ, `Edit`, `Delete`; tab Linked widgets
  rỗng hiện câu trên trong khi đầu trang vẫn hiện `12 widgets with the same formula`. Page: Delete khi usage có 1 widget
  → hộp thoại liệt kê tên widget, bấm `Delete anyway` gọi `remove(id, true)`; usage và ratios rỗng → `remove(id, false)`.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit**.

### Task 9: web-v2 — form tạo / sửa

**Files:**
- Create: `metrics/form/MetricFormPage.tsx`, `MetricFormView.tsx`, `metricForm.utils.ts`, `useMeasureCheck.ts`,
  `MetricFilterField.tsx`
- Test: `metrics/form/metricForm.utils.test.ts`, `metrics/form/MetricFormPage.test.tsx`

**Interfaces:**
- Consumes: Task 4–6; `useRlsFilter` + `RlsFilterModalView` (`features/data-warehouse/schema/rls/`) cho điều kiện lọc;
  bảng qua `SchemaService` sẵn có của web-v2.
- Produces:
  - `metricFormSchema` (zod) và `type MetricFormValues = { displayName; name; type: 'simple' | 'ratio'; dbName; tblName; aggregation; formula; filters: JsonObject[]; timeField?; numeratorId?; denominatorId?; format: 'number' | 'percent' | 'currency'; currencyCode; direction; description; synonyms: string[]; targets: MetricTarget[] }`.
  - `formValuesOf(detail?: MetricDetail): MetricFormValues` (sửa: định nghĩa lấy từ bản chờ nếu có, ngược lại bản có
    hiệu lực; công thức = `formulaText`).
  - `inputOf(values, measure: MeasureExpr, original?: MetricDetail): Partial<MetricInput>` — khi sửa chỉ gửi trường
    đổi; `definitionChanged(values, original): boolean`.
  - `useMeasureCheck(dbName, tblName, formula)` → `{ measure?: MeasureExpr; error?: string; checking: boolean }`, gọi
    `parseMeasure` sau 300 ms ngừng gõ, huỷ request cũ.
  - `draftDefinition(values, measure?): MetricDefinition | undefined` — định nghĩa hợp lệ hiện tại cho xem trước.

Hành vi (spec, mục "Form tạo / sửa"):
- Trang bọc `<AdminOnly>`. Bố cục hai cột: form trái, `<MetricPreviewPanel>` (Task 10) phải.
- Mã tự sinh bằng `metricNameOf` khi tạo cho tới khi người dùng sửa tay ô mã; khi sửa: chỉ đọc.
- Đơn: chọn database → bảng; aggregation; ô công thức (gợi ý tên cột của bảng; lỗi của `useMeasureCheck` hiện dưới ô);
  `MetricFilterField` mở `RlsFilterModalView` với cột của bảng gốc, lưu qua `metricFiltersOf`; cột thời gian chỉ liệt kê
  cột ngày/giờ.
- Tỷ lệ: hai select chỉ gồm metric `simple`, không hỏng, khác chính nó (từ `list` với `definition`); cảnh báo
  `ratioWarnings`: `different_tables` → `"Works in the catalog and chatbot, but cannot be used in widgets yet"`,
  `no_time_field` → `"No per-period values: a component has no time field"`.
- Định dạng (Number / Currency + mã / Percent), hướng, mô tả, tên khác (`Select mode="tags"`), chỉ tiêu (bảng thêm/xoá).
- Sửa metric `certified` và `definitionChanged` → `Alert` `"Saving creates a pending version. Widgets keep using the running version until it is certified."`.
- Lưu: tạo → `create` rồi `metricPath(id)`; sửa → `update(id, inputOf(...))` rồi `metricPath(id)`. Nút lưu khoá khi công
  thức đang kiểm tra hoặc lỗi. Lỗi server → trường liên quan nếu thông báo chứa tên trường (`name`, `formula`/`measure`,
  `numerator`, `denominator`), ngược lại `Alert` đầu form.
- Rời trang khi form `isDirty` và chưa lưu xong → `useBlocker` hỏi xác nhận.

- [ ] **Step 1: Viết test thất bại** — `metricForm.utils.test.ts`: schema từ chối mã `2abc` và tỷ lệ thiếu mẫu; `inputOf`
  khi chỉ đổi mô tả không có `definition`; `formValuesOf` của metric có bản chờ lấy định nghĩa bản chờ; `draftDefinition`
  trả `undefined` khi chưa có `measure`. `MetricFormPage.test.tsx`: gõ `amount - cost`, service `parseMeasure` reject
  `"column 'cost' … at position 9"` → câu đó hiện dưới ô và nút Save khoá; sửa tên rồi bấm link khác → hộp xác nhận;
  lưu thành công rồi điều hướng → không hỏi.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit**.

### Task 10: web-v2 — khung xem trước

**Files:**
- Create: `metrics/preview/MetricPreviewPanel.tsx`, `useMetricPreview.ts`, `MetricPreviewPanel.stories.tsx`
- Test: `metrics/preview/MetricPreviewPanel.test.tsx`, `metrics/preview/useMetricPreview.test.ts`

**Interfaces:**
- Consumes: `draftDefinition` (Task 9), `lastFullMonth`, `lastFullMonths`, `formatMetricValue` (Task 5),
  `SemanticService.preview`, `SemanticService.query`.
- Produces: `<MetricPreviewPanel definition?: MetricDefinition format?: string runningMetricId?: number />`;
  `useMetricPreview(definition, runningMetricId)` → `{ value?, series?: { label: string; value: number | null }[], running?, deltaPercent?, error?, loading }`.

Hành vi:
- Gọi `preview` 500 ms sau lần đổi định nghĩa cuối, chỉ khi `definition` có giá trị; khoá cache theo JSON của định nghĩa.
- Đơn có cột thời gian: một lần `preview` với dimension `{field: <TableField của time_field>, timeGrain: 'month'}` và
  `lastFullMonths(now, 6)` → biểu đồ cột 6 tháng (Highcharts của `shared/`) + số của tháng cuối. Đơn không có cột thời
  gian: một số trên toàn bộ dữ liệu. Tỷ lệ: một số của tháng trọn gần nhất (hoặc toàn bộ nếu thiếu cột thời gian).
- `runningMetricId` có (sửa metric đã duyệt): thêm cột `Running` từ `query` cùng kỳ, cột `After this change`, và
  `deltaPercent` (ẩn khi số đang chạy là 0 hoặc null).
- Lỗi server → `Alert` với thông báo server trong khung; form không bị ảnh hưởng. Chưa có định nghĩa hợp lệ →
  `"Complete the formula to see a preview"`.

- [ ] **Step 1: Viết test thất bại** — hook (fake timers): đổi định nghĩa 3 lần trong 200 ms → `preview` gọi **một** lần;
  `preview` reject `"table sales.nope not found"` → `error` có câu đó. Panel: có `running` 100 và `value` 110 → hiện
  `+10%`; `running` 0 → không có phần trăm.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit**.

### Task 11: Tài liệu và kiểm tra cuối

**Files:**
- Modify: `web-v2/docs/DATA_WAREHOUSE.md` (mục Metrics: route, API, quyền, hai con số widget),
  `docs/superpowers/specs/2026-12-15-semantic-layer-metrics-page-design.md` (mục 4 "Thay đổi server": ghi đã chọn
  `/semantic/preview` cho bản chờ, bỏ `version` của `/semantic/query`).

- [ ] **Step 1:** Cập nhật hai tài liệu.
- [ ] **Step 2: Chạy** `cd web-v2 && pnpm typecheck && pnpm lint && pnpm test:run && pnpm build` → tất cả PASS.
- [ ] **Step 3: Chạy** mọi suite `co.datainsider.semantic.*` và `QueryControllerTest` → PASS.
- [ ] **Step 4:** Chạy thử với stack docker (`../docker`, `pnpm dev`): đăng nhập admin, Rescan, duyệt một nháp, sửa
  công thức một metric đã duyệt và thấy hai số ở khung xem trước, xoá một metric. Ghi lại điều chưa kiểm được.
- [ ] **Step 5: Commit**.
