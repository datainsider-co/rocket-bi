# RocketBI MCP — Phần 1: service MCP và tool cho AI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Service `rocket-bi-mcp` (TypeScript) cho AI client gọi 5 tool `list_metrics`, `query_metrics`,
`search_dashboards`, `show_dashboard`, `save_widget` trên dữ liệu RocketBI, bằng quyền của chính người dùng; server Scala
bổ sung những gì các tool cần.

**Architecture:** Thư mục mới `mcp/` là service Node/TS dùng SDK MCP chính thức, Streamable HTTP ở `/mcp`, không giữ
trạng thái. Mỗi request MCP mang `Authorization: Bearer <token>`; service chuyển token sang RocketBI dưới dạng header
`Authorization: <token>` (cách `LoggedInUserParser.getSessionId` đọc session id hôm nay). Phần này dùng **session id**
làm token tạm; Phần 2 thay bằng OAuth mà không đổi tool. Mọi số liệu lấy từ `/semantic/query` và `/chart/query`.

**Tech Stack:** Server: Scala 2.12, Finatra 20.5, ScalaTest. `mcp/`: Node 22, TypeScript, pnpm (như `web-v2/`),
`@modelcontextprotocol/sdk`, `zod`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-mcp-server-design.md`

## Phạm vi và các phần sau

Spec có năm bước; mỗi phần một kế hoạch, chạy và kiểm thử được riêng:

1. **Phần 1 (kế hoạch này):** server bổ sung (chỉ tiêu trong catalog, widget lưu được theo 4 kiểu + khoảng thời gian,
   tìm dashboard); service `mcp/` với 5 tool, kết quả dạng text + có cấu trúc, **chưa có UI**; xác thực tạm bằng session id.
2. **Phần 2:** OAuth trong server Scala (token theo user, giới hạn route, lưu MySQL), trang đồng ý và thu hồi trên web-v2,
   gateway phát hành gom web-v2, API, `/oauth/*`, `/.well-known/*`, `/mcp` về một domain HTTPS.
3. **Phần 3:** MCP App widget (entry trong web-v2, HTML một file), lọc trong chat qua `query_metrics`, đổi kiểu, nút lưu.
4. **Phần 4:** MCP App dashboard, `run_widget_query`, dữ liệu của `show_dashboard` áp **bộ lọc mặc định của dashboard**
   (ngày chính, filter widget) bằng chính code `features/dashboard/controls` của web-v2.
5. **Phần 5:** bộ tự host: image web-v2 thay `rocket-bi-web` v1, image `rocket-bi-mcp`, tài liệu cài đặt.

**Giới hạn có chủ đích của Phần 1:** `show_dashboard` chạy mỗi widget với setting của chính nó (không áp bộ lọc của
dashboard) và nói rõ điều đó trong kết quả (`filters_applied: "widget_only"`). Phần 4 bỏ giới hạn này.

## Global Constraints

- Thêm API mới, **không đổi** request/response của API cũ (trường mới phải có giá trị mặc định, JSON cũ vẫn đọc được).
- Mọi truy vấn và thao tác ghi chạy bằng quyền của người dùng: `mcp/` **không** có tài khoản dịch vụ, không dùng
  `api_key` cấp tổ chức.
- Token không bao giờ xuất hiện trong nội dung tool trả về, log của `mcp/`, hay thông điệp lỗi.
- Số trong chat lấy từ cùng `/semantic/query` (cho `query_metrics`) và `/chart/query` (cho `show_dashboard`) mà web dùng;
  `mcp/` không tự tính lại số.
- `chart_type` ∈ `table`, `number`, `line`, `column`; mặc định `table`.
- Thao tác ghi duy nhất: tạo dashboard và **thêm** widget. Không sửa, xoá, di chuyển widget có sẵn.
- Widget lưu giữ `MetricFunction(metricId, metricName)` (không SQL đã mở rộng).
- Giới hạn dữ liệu trả cho AI: `query_metrics` tối đa 200 dòng, mỗi widget trong `show_dashboard` tối đa 50 dòng; khi cắt
  thì kèm `truncated: true` và `total_rows`.
- Tên tool, mô tả tool, tên trường kết quả: tiếng Anh, `snake_case`. Thông điệp lỗi cho AI: tiếng Anh, nói rõ bước tiếp
  theo (ví dụ "call list_metrics to see available metric names").
- Commit theo skill `/commit` của repo: không có dòng `Co-Authored-By`.

## Review Focus

1. Session hết hạn hoặc sai → tool trả lỗi MCP `isError` "RocketBI session expired or invalid, sign in again", không 500,
   không lộ token (Task 4).
2. AI dùng tên metric không có trong catalog (bịa hoặc gõ sai) → lỗi nêu đúng tên sai và gợi ý gọi `list_metrics`, không
   gửi request rỗng sang server (Task 5).
3. Kết quả rất nhiều dòng (dimension là `customer_id`) → cắt còn 200, `truncated: true`, `total_rows` đúng (Task 5).
4. Lưu vào dashboard người dùng chỉ được xem → lỗi "you cannot edit dashboard <tên>", không tạo widget, không lỗi 500
   (Task 7).
5. Lưu truy vấn không lưu được (metric khác bảng gốc, hoặc có `time_range` mà các metric khác cột thời gian) → `save_widget`
   từ chối kèm lý do và gợi ý tách widget (Task 2, Task 7).

---

## File Structure

```
server/src/main/scala/co/datainsider/semantic/
  service/SemanticCatalogService.scala        # CatalogMetric + targets
  service/SemanticQueryService.scala          # savableSetting theo chart_type + time range
  service/SavableSettingBuilder.scala         # mới: dựng ChartSetting lưu được (pure)
  domain/ChartTypes.scala                     # mới: table/number/line/column
  controller/request/SemanticQueryRequest.scala  # + chartType
server/src/main/scala/co/datainsider/bi/
  controller/http/DirectoryController.scala   # + POST /directories/dashboards/search
  service/DirectoryService.scala              # + searchDashboards
  domain/request/DirectoryRequest.scala       # + SearchDashboardsRequest
mcp/
  package.json, tsconfig.json, vitest.config.ts, README.md
  src/main.ts                 # đọc env, mở HTTP
  src/server.ts               # dựng McpServer, đăng ký tool, xác thực
  src/rocketbi/client.ts      # gọi API RocketBI với token người dùng
  src/rocketbi/conditions.ts  # filter của tool → JSON Condition (pure)
  src/rocketbi/widget.ts      # dựng Widget/Position để lưu (pure)
  src/tools/listMetrics.ts, queryMetrics.ts, searchDashboards.ts, showDashboard.ts, saveWidget.ts
  src/tools/*.test.ts, src/rocketbi/*.test.ts
```

Lệnh test server: `cd server && mvn -q test -Dsuites=<FQCN>`. Lệnh test `mcp/`: `cd mcp && pnpm test`.

---

### Task 1: Chỉ tiêu trong catalog

**Files:**
- Modify: `server/src/main/scala/co/datainsider/semantic/service/SemanticCatalogService.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/service/SemanticCatalogServiceTest.scala`

**Interfaces:**
- Produces: `CatalogMetric` thêm `targets: Seq[MetricTarget] = Seq.empty` (sau `direction`), lấy từ `metric.targets`.
  JSON `GET /semantic/catalog` có thêm `targets: [{grain, value, valid_from, valid_to}]`.

- [ ] **Step 1: Viết test thất bại** — trong `SemanticCatalogServiceTest`: metric certified có
  `targets = Seq(MetricTarget("month", 1000000.0, Some("2026-01-01"), None))` → `catalog(orgId).head.targets` bằng đúng
  seq đó; metric không có chỉ tiêu → `targets.isEmpty`.
- [ ] **Step 2: Chạy** `-Dsuites=co.datainsider.semantic.service.SemanticCatalogServiceTest` → FAIL (không biên dịch).
- [ ] **Step 3: Thêm trường** và gán trong `catalog`.
- [ ] **Step 4: Chạy lại** suite trên và `co.datainsider.semantic.controller.SemanticControllerTest` → PASS.
- [ ] **Step 5: Commit** — `Return metric targets in the semantic catalog`.

### Task 2: Widget lưu được theo kiểu biểu đồ và khoảng thời gian

**Files:**
- Create: `server/src/main/scala/co/datainsider/semantic/domain/ChartTypes.scala`
- Create: `server/src/main/scala/co/datainsider/semantic/service/SavableSettingBuilder.scala`
- Modify: `server/src/main/scala/co/datainsider/semantic/controller/request/SemanticQueryRequest.scala`,
  `server/src/main/scala/co/datainsider/semantic/service/SemanticQueryService.scala`
- Test: `server/src/test/scala/co/datainsider/semantic/service/SavableSettingBuilderTest.scala`, thêm case vào
  `SemanticQueryServiceTest.scala`

**Interfaces:**
- Produces:
  - `object ChartTypes { val Table = "table"; val Number = "number"; val Line = "line"; val Column = "column"; val All: Set[String] }`
  - `SemanticQueryRequest` thêm `chartType: Option[String] = None` (trước `@Inject request`); giá trị ngoài `ChartTypes.All`
    → `BadRequestError` "unsupported chart type '<x>', expected one of column, line, number, table".
  - `case class SavableMetric(id: Long, name: String, timeField: Option[String])`
  - `object SavableSettingBuilder { def build(chartType: String, dimensions: Seq[TableColumn], metrics: Seq[SavableMetric], base: (String, String), filters: Seq[Condition], range: Option[TimeRange]): Either[String, ChartSetting] }`
  - `SemanticQueryResponse` thêm `unsavableReason: Option[String] = None`: có giá trị khi và chỉ khi `querySetting = None`.

Quy tắc của `build` (lý do `Left` bằng tiếng Anh, đúng các chuỗi dưới đây):

| `chartType` | Điều kiện | Setting |
|---|---|---|
| `table` | — | `TableChartSetting(columns = dims ++ metrics)` |
| `number` | 0 dimension, 1 metric; khác → `Left("a number chart needs one metric and no dimension")` | `NumberChartSetting(value = metric)` |
| `line`, `column` | 1 dimension: `xAxis` = dim, `yAxis` = metrics; 2 dimension và 1 metric: `legend` = dim thứ hai; khác → `Left("a line or column chart needs one dimension, or two dimensions and one metric")` | `SeriesChartSetting` |

- `options` của setting: `class_name` = `table_chart_setting` / `number_chart_setting` / `highcharts_series_chart_setting`
  (như `web-v2/src/features/dashboard/charts/vizClass.ts` và `table/collapseTable.utils`) và với series thêm
  `chart -> { type -> "line" | "column" }` (web-v2 đọc ở `seriesTabs.utils.ts`).
- `filters` + `range` gộp vào **một** `And(...)` trong `filters` của setting (bảng OR các phần tử `filters`). `range` thành
  `GreaterThanOrEqual(timeField, from)` và `LessThan(timeField, to)` trên `TableField(base, timeField)`.
- `range` có mà các metric không cùng **một** `timeField` → `Left("metrics with different time fields cannot share one saved time range; save them as separate widgets")`.
- `SemanticQueryService`: nhiều bảng gốc → `unsavableReason = Some("metrics from different base tables cannot be saved as one widget; save them as separate widgets")`;
  ngược lại gọi `build` (`chartType` mặc định `table`), `Left` → `querySetting = None`, `unsavableReason = Some(lý do)`.

- [ ] **Step 1: Viết test thất bại** `SavableSettingBuilderTest extends FunSuite`:
  - `table`, dim `region`, 2 metric → `TableChartSetting` với 3 cột, cột metric là `MetricFunction(id, name)`.
  - `number`, 0 dim, 1 metric → `NumberChartSetting`; `number` với 1 dim → `Left` đúng chuỗi.
  - `line` 1 dim 2 metric → `SeriesChartSetting(xAxis = dim, yAxis = 2 cột, legend = None)`, `options("chart")` có
    `type = "line"`; `column` 2 dim 1 metric → `legend` = dim thứ hai; `column` 2 dim 2 metric → `Left`.
  - range `TimeRange("2026-11-01","2026-12-01")`, 2 metric cùng `timeField = created_at`, filter `Equal(region,"north")` →
    `filters` là một `And` chứa `Equal`, `GreaterThanOrEqual(created_at,"2026-11-01")`, `LessThan(created_at,"2026-12-01")`.
  - Review Focus 5: range với 2 metric khác `timeField` → `Left` đúng chuỗi.
  - JSON round-trip qua `Serializer` của setting `line` giữ nguyên `MetricFunction`.
- [ ] **Step 2: Chạy** `-Dsuites=co.datainsider.semantic.service.SavableSettingBuilderTest` → FAIL.
- [ ] **Step 3: Viết** `ChartTypes`, `SavableSettingBuilder`; thay `savableSetting` trong `SemanticQueryService` bằng `build`.
- [ ] **Step 4: Thêm case vào `SemanticQueryServiceTest`**: `chartType = Some("line")` + `timeRange` → `querySetting` là
  `SeriesChartSetting` có filter thời gian; hai bảng gốc → `querySetting = None`, `unsavableReason` đúng chuỗi;
  `chartType = Some("pie")` → `BadRequestError`.
- [ ] **Step 5: Chạy** `SavableSettingBuilderTest`, `SemanticQueryServiceTest`, `SemanticControllerTest` → PASS.
- [ ] **Step 6: Commit** — `Build savable metric widgets for each chart type with their time range`.

### Task 3: Tìm dashboard theo tên

**Files:**
- Modify: `server/src/main/scala/co/datainsider/bi/domain/request/DirectoryRequest.scala`,
  `server/src/main/scala/co/datainsider/bi/service/DirectoryService.scala`,
  `server/src/main/scala/co/datainsider/bi/controller/http/DirectoryController.scala`
- Test: thêm case vào `server/src/test/scala/co/datainsider/bi/controller/DirectoryControllerTest.scala`

**Interfaces:**
- Produces:
  - `case class SearchDashboardsRequest(keyword: String, from: Int = 0, size: Int = 20, @Inject request: Request = null) extends LoggedInRequest`
  - `DirectoryService.searchDashboards(request: SearchDashboardsRequest): Future[PaginationResponse[Directory]]` —
    directory `dashboard`, chưa xoá, **người dùng sở hữu hoặc được chia sẻ** (`listShared`), `name` chứa `keyword` không
    phân biệt hoa thường, sắp theo `updatedDate` giảm dần. `size` tối đa 50.
  - Route `filter[MustLoggedInFilter].post("/directories/dashboards/search")` → `PaginationResponse[DirectoryResponse]`
    (cùng kiểu `toDirectoryResponse` hiện có).

- [ ] **Step 1: Viết test thất bại**: user A có dashboard "Doanh thu tuần" và "Kho"; user B chia sẻ "Doanh thu tháng" cho A;
  dashboard "Doanh thu cũ" của A đã xoá → A tìm `"doanh thu"` được đúng 2 kết quả (của mình + được chia sẻ), không có cái
  đã xoá; user C (không được chia sẻ) tìm `"doanh thu"` → 0.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Search dashboards a user can open by name`.

### Task 4: Khung service `mcp/` và xác thực

**Files:**
- Create: `mcp/package.json` (`"packageManager"` cùng pnpm với `web-v2/`; scripts `dev`, `build`, `test`, `start`),
  `mcp/tsconfig.json`, `mcp/vitest.config.ts`, `mcp/src/main.ts`, `mcp/src/server.ts`, `mcp/src/rocketbi/client.ts`,
  `mcp/README.md`
- Test: `mcp/src/server.test.ts`, `mcp/src/rocketbi/client.test.ts`

**Interfaces:**
- Produces:
  - Env: `ROCKETBI_API_URL` (bắt buộc, ví dụ `http://localhost:8080`), `MCP_PORT` (mặc định `3100`).
  - `class RocketBiError extends Error { status: number }`; `class RocketBiClient { constructor(baseUrl: string, token: string, fetchFn?: typeof fetch); get<T>(path: string): Promise<T>; post<T>(path: string, body: unknown): Promise<T> }`
    — gửi header `Authorization: <token>` (không có tiền tố `Bearer`), body/JSON snake_case như server.
    HTTP `401` (server ném `UnAuthenticatedError` khi phiên sai/hết hạn) → `RocketBiError(401, "RocketBI session expired or invalid, sign in again")`;
    lỗi khác (kể cả `403`) giữ `status` và `message` của server, **không** chép token.
  - `function createServer(client: RocketBiClient): McpServer` — đăng ký tool của Task 5–7.
  - HTTP: `POST /mcp` (Streamable HTTP, chế độ không giữ session); thiếu `Authorization: Bearer …` → HTTP `401` kèm
    `WWW-Authenticate: Bearer`. `GET /health` → `200 ok`.
  - `function toToolError(e: unknown): CallToolResult` — `{ isError: true, content: [{ type: "text", text: <message> }] }`.

- [ ] **Step 1: Viết test thất bại**:
  - `client.test.ts` (fetch giả): gửi đúng `Authorization: abc` tới `${base}/semantic/catalog`; server trả 401 →
    `RocketBiError` status 401 với đúng thông điệp ở trên; thông điệp lỗi không chứa `abc` (Review Focus 1).
  - `server.test.ts`: `POST /mcp` không header → 401 + `WWW-Authenticate`; `tools/list` có header → đủ 5 tên tool (đăng ký
    stub ở task này, các task sau thay bằng bản thật).
- [ ] **Step 2: Chạy** `cd mcp && pnpm install && pnpm test` → FAIL.
- [ ] **Step 3: Viết** khung, `RocketBiClient`, `toToolError`. Mỗi request MCP dựng một `RocketBiClient` từ bearer token
  của chính request đó.
- [ ] **Step 4: Chạy lại** → PASS. `README.md`: cách chạy với stack docker local và lệnh
  `claude mcp add --transport http rocketbi http://localhost:3100/mcp --header "Authorization: Bearer <ssid>"`.
- [ ] **Step 5: Commit** — `Scaffold the RocketBI MCP service`.

### Task 5: `list_metrics` và `query_metrics`

**Files:**
- Create: `mcp/src/tools/listMetrics.ts`, `mcp/src/tools/queryMetrics.ts`, `mcp/src/rocketbi/conditions.ts`
- Test: `mcp/src/tools/listMetrics.test.ts`, `mcp/src/tools/queryMetrics.test.ts`, `mcp/src/rocketbi/conditions.test.ts`

**Interfaces:**
- Consumes: Task 1 (`targets` trong catalog), Task 2 (`chart_type`, `query_setting`, `unsavable_reason`), Task 4.
- Produces:
  - `list_metrics` — input `{ keyword?: string }` (lọc theo `name`, `display_name`, `synonyms`, không phân biệt hoa
    thường). Output `structuredContent: { metrics: CatalogMetric[] }` (giữ nguyên JSON catalog) + text liệt kê
    `name — display_name: description` mỗi dòng.
  - Kiểu filter của tool: `type ToolFilter = { table: string /* "db.tbl" */; column: string; op: "eq"|"neq"|"gt"|"gte"|"lt"|"lte"|"in"|"not_in"|"between"|"is_null"|"not_null"; value?: string; values?: string[] }`.
  - `function toCondition(f: ToolFilter, columnType: string): JsonObject` — ánh xạ sang `class_name` của server: `equal`,
    `not_equal`, `greater_than`, `greater_than_or_equal`, `less_than`, `less_than_or_equal`, `in` (`possible_values`),
    `not_in`, `between` (`min`, `max` = `values[0..1]`), `null`, `not_null`; `field` là `table_field` với `field_type` =
    `columnType`. Thiếu `value`/`values` đúng loại → ném `Error` nêu cột và op.
  - `query_metrics` — input `{ metrics: string[] /* name */; dimensions?: { table: string; column: string; time_grain?: "day"|"week"|"month"|"quarter"|"year" }[]; filters?: ToolFilter[]; time_range?: { from: string; to: string }; chart_type?: "table"|"number"|"line"|"column"; limit?: number }`.
    Đổi tên → id và tra kiểu cột qua catalog (gọi `/semantic/catalog` một lần mỗi lệnh gọi tool), gọi
    `POST /semantic/query` với `limit` gửi lên server = `min(limit ?? 200, 200) + 1` để biết có bị cắt không.
    Output `structuredContent: { headers, rows, total_rows, truncated, chart_type, query_setting, unsavable_reason }`
    (`rows` tối đa 200) + text: bảng markdown 20 dòng đầu.

- [ ] **Step 1: Viết test thất bại** (client giả trả catalog và kết quả cố định):
  - `conditions.test.ts`: mỗi `op` ra đúng `class_name` và trường; `in` thiếu `values` → lỗi chứa tên cột.
  - `listMetrics.test.ts`: keyword `"gmv"` khớp qua `synonyms`; text có `doanh_thu — Doanh thu`.
  - `queryMetrics.test.ts`:
    - `metrics: ["doanh_thu"]`, dim `sales.customers.region` → body gửi `/semantic/query` có `metric_ids: [7]`,
      `dimensions[0].field.class_name = "table_field"`, `chart_type = "table"`.
    - Review Focus 2: `metrics: ["doanh_so"]` không có trong catalog → `isError`, text chứa `doanh_so` và `list_metrics`;
      client **không** nhận request `/semantic/query`.
    - Review Focus 3: server trả 201 dòng → `rows.length = 200`, `truncated = true`; trả 5 dòng → `truncated = false`,
      `total_rows = 5`.
    - Dimension ở bảng không có trong `tables` của metric → `isError` nêu metric và cột (không gọi server).
- [ ] **Step 2: Chạy** `pnpm test` → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Let AI clients list and query metrics`.

### Task 6: `search_dashboards` và `show_dashboard`

**Files:**
- Create: `mcp/src/tools/searchDashboards.ts`, `mcp/src/tools/showDashboard.ts`
- Test: `mcp/src/tools/searchDashboards.test.ts`, `mcp/src/tools/showDashboard.test.ts`

**Interfaces:**
- Consumes: Task 1, Task 3 (`POST /directories/dashboards/search`), Task 4; `GET /dashboards/:id`, `POST /chart/query`.
- Produces:
  - `search_dashboards` — input `{ keyword: string; limit?: number /* ≤ 20 */ }` → `structuredContent: { dashboards: { id, name, owner, updated_at, url }[] }`;
    `url` = `${ROCKETBI_WEB_URL}/dashboard/<slug>-<id>` (cùng dạng `dashboardPath` trong `web-v2/src/shared/routing/idParam.ts`) (env mới `ROCKETBI_WEB_URL`, mặc định bằng `ROCKETBI_API_URL`).
  - `show_dashboard` — input `{ dashboard_id: number }` →
    `structuredContent: { id, name, url, filters_applied: "widget_only", widgets: { id, name, chart_type, metrics: { name, display_name, direction, targets }[], headers, rows, total_rows, truncated, error? }[] }`.
    Chỉ widget chart (bỏ text, ảnh, tab, filter); mỗi widget chạy `/chart/query` với `query_setting` của nó, tối đa 4
    request song song, cắt 50 dòng. Metric của widget = mọi node `class_name = "metric"` trong setting, tra
    `direction`/`targets` từ catalog; metric không còn trong catalog → vẫn liệt kê tên, `targets: []`. Một widget lỗi →
    `error` của widget đó, các widget khác vẫn trả.

- [ ] **Step 1: Viết test thất bại**: dashboard giả 3 widget (bảng dùng metric 7, số không metric, text) → `widgets` có 2
  phần tử; phần tử đầu có `metrics[0].targets` lấy từ catalog; widget số trả lỗi từ server → có `error`, widget kia vẫn có
  `rows`; `filters_applied = "widget_only"`; `search_dashboards` giới hạn 20 và có `url`.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Let AI clients find and read dashboards`.

### Task 7: `save_widget`

**Files:**
- Create: `mcp/src/tools/saveWidget.ts`, `mcp/src/rocketbi/widget.ts`
- Test: `mcp/src/tools/saveWidget.test.ts`, `mcp/src/rocketbi/widget.test.ts`

**Interfaces:**
- Consumes: Task 2, Task 4, Task 5 (cùng input truy vấn); `GET /directories/root`, `POST /dashboards/create`,
  `GET /dashboards/:id`, `POST /dashboards/:id/widgets/create`.
- Produces:
  - `save_widget` — input `{ title: string; query: <input của query_metrics>; dashboard_id?: number; new_dashboard_name?: string }`
    (đúng một trong hai `dashboard_id` / `new_dashboard_name`). Gọi lại `/semantic/query` để lấy `query_setting` mới nhất
    (không nhận setting do AI gửi). `query_setting = null` → `isError` với `unsavable_reason` + "save them as separate
    widgets" (Review Focus 5). Dashboard mới tạo trong thư mục gốc của người dùng.
    Output `{ dashboard_id, widget_id, url }`.
  - `function buildChartWidget(title: string, setting: JsonObject, chartType: string): JsonObject` — widget chart với
    `name = title`, `setting`, `extra_data.current_chart_type` = `table`/`number`/`line`/`column`.
  - `function bottomPosition(existing: { row: number; height: number }[], chartType: string): Position` — `row` =
    `max(row + height)` (0 nếu rỗng), `column = 0`, kích thước mặc định: number `4×4`, khác `8×8` (cột × hàng lưới).

- [ ] **Step 1: Viết test thất bại**:
  - `widget.test.ts`: `bottomPosition([{row:0,height:6},{row:2,height:10}], "line")` → `row = 12`; rỗng → `row = 0`.
  - `saveWidget.test.ts`: lưu vào dashboard 5 → request tạo widget có `setting` = `query_setting` server trả, chứa node
    `class_name: "metric"`; `new_dashboard_name` → gọi `/dashboards/create` với `parent_directory_id` = id thư mục gốc;
    cả hai hoặc không cái nào → `isError`; Review Focus 4: server trả 403 khi tạo widget → `isError` "you cannot edit
    dashboard <tên>"; Review Focus 5: `query_setting = null` → `isError` chứa `unsavable_reason`, không gọi tạo widget.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** — `Let AI clients save metric widgets to dashboards`.

### Task 8: Chạy thử đầu cuối với Claude Code

**Files:**
- Modify: `mcp/README.md` (kết quả và các bước thử)

- [ ] **Step 1:** Chạy stack docker local và server đã build từ nhánh này; `cd mcp && ROCKETBI_API_URL=http://localhost:8080 pnpm dev`.
- [ ] **Step 2:** Lấy `ssid` của một user **không phải admin** có metric certified trong tổ chức; thêm server bằng lệnh
  `claude mcp add` ở README.
- [ ] **Step 3:** Trong Claude Code hỏi lần lượt và đối chiếu với web: "có những metric nào?"; "doanh thu theo vùng tháng
  11" (số khớp widget tương ứng trên web); "lưu thành biểu đồ cột vào dashboard mới tên MCP test" (mở `url` thấy widget,
  filter tháng 11 có trong widget, kiểu cột); "dashboard <tên> tuần này có ổn không" (AI dùng `targets`).
- [ ] **Step 4:** Đổi `ssid` thành chuỗi sai → tool trả "session expired or invalid", log `mcp/` không có token.
- [ ] **Step 5: Commit** — `Document trying the MCP service with Claude Code`.
