# RocketBI MCP server

Ngày: 2026-12-15 · Trạng thái: chờ duyệt bản cuối

## Bối cảnh và lý do

Spec semantic layer (`2026-12-14-semantic-layer-design.md`) dựng danh mục metric cho một **chatbot của RocketBI** (dự
án sau). Dự án đó đổi hướng: RocketBI **không tự dựng chatbot** (LLM, vòng lặp agent, khung chat). Thay vào đó RocketBI
trở thành một **MCP server**: khách tự host RocketBI, rồi dùng AI client nào tuỳ họ (Claude, ChatGPT, VS Code, …) để
hỏi dữ liệu. MCP là chuẩn chung nên RocketBI không phụ thuộc nhà cung cấp LLM nào, và không phải nuôi LLM.

Khi câu hỏi liên quan tới dữ liệu RocketBI, client không tự vẽ câu trả lời: RocketBI trả về **UI của chính nó** (widget,
dashboard) hiển thị ngay trong khung chat, dùng chuẩn mở rộng **MCP Apps** (tool trả về một trang HTML, client hiển thị
trong iframe cô lập). Người dùng xem, lọc trong chat, và bấm **lưu vào dashboard**.

Ba mục đích của chatbot cũ vẫn giữ, chỉ đổi người làm phần "hiểu câu hỏi":

1. Trả lời câu hỏi về dữ liệu, tự tìm metric phù hợp → AI client đọc catalog qua tool, gọi tool truy vấn.
2. Câu trả lời thành widget, thêm được vào dashboard → UI widget trong chat + nút lưu.
3. Hỏi về một dashboard ("tuần này số liệu có ổn không") → tool trả dashboard (UI) kèm dữ liệu dạng có cấu trúc gồm
   metric, giá trị, chỉ tiêu (`targets`) và `direction` của từng widget; AI client tự đánh giá.

## Mục tiêu

- Một service MCP chạy cùng bộ docker tự host, nói giao thức MCP (Streamable HTTP) với mọi client chuẩn.
- Tool đọc: danh mục metric, tìm dashboard. Tool có UI: kết quả truy vấn metric dưới dạng widget, dashboard.
- Trong UI ở chat: xem, lọc (theo dimension, khoảng thời gian; với dashboard là bộ lọc sẵn có của dashboard), lưu widget
  vào một dashboard có sẵn hoặc dashboard mới.
- Mọi truy vấn và mọi thao tác ghi chạy **bằng quyền của chính người dùng** đang chat (RLS, chia sẻ dashboard giữ nguyên).
- Đăng nhập kiểu "Connect GitHub": người dùng bấm kết nối trong client, được đưa tới trang đăng nhập + đồng ý của RocketBI,
  sau đó chat mà không phải dán gì.
- Client không hỗ trợ MCP Apps vẫn dùng được: mọi tool trả thêm bản text/dữ liệu có cấu trúc.

## Không làm (non-goals)

- Chatbot, LLM, agent bên trong RocketBI.
- Đánh giá "ổn / không ổn" ở server: server chỉ trả số, chỉ tiêu và hướng tốt/xấu; client tự kết luận.
- Sửa định nghĩa metric, duyệt metric, chạy scan qua MCP (vẫn làm trên web-v2, chỉ admin).
- Sửa, xoá, sắp xếp widget có sẵn trên dashboard qua MCP. Thao tác ghi duy nhất là **thêm** widget (vào dashboard có sẵn
  hoặc dashboard mới tạo).
- Truy vấn bằng SQL tự do hoặc chọn cột thô ngoài catalog.
- Bản host dùng chung do đội RocketBI vận hành; mỗi khách tự host.

## Điều phải tránh (anti-goals)

- Qua MCP thấy được dữ liệu mà người dùng không xem được trên web (dùng chung một tài khoản dịch vụ cho mọi người).
- Số trong chat khác số trên dashboard cho cùng một metric và bộ lọc.
- Lưu từ chat làm hỏng dashboard (widget mất liên kết metric, đè layout widget khác).
- Token RocketBI lọt vào iframe UI hoặc vào ngữ cảnh của LLM.

## Ràng buộc và hiện trạng

- Semantic layer phần 1 và 2 đã có: `GET /semantic/catalog`, `POST /semantic/query`
  (`SemanticQueryResponse(headers, records, querySetting)`; `querySetting = None` khi các metric khác bảng gốc),
  `GET /semantic/metrics/:id/usage` (`server/.../semantic/controller/SemanticController.scala`).
- Dashboard/widget: `GET /dashboards/:id`, `POST /dashboards/create`, `POST /dashboards/:id/widgets/create`,
  `GET /dashboards/:id/widgets/:wid` (`DashboardController.scala`); truy vấn widget qua `/chart/query`.
- Xác thực hiện tại (`LoggedInUserParser`): cookie `ssid` hoặc header `Authorization` = session id (theo từng user);
  nếu không có thì `api_key` trong query/body. **API key là cấp tổ chức** (`ApiKeyInfo` không gắn user, username = chính
  key, quyền riêng) — không dùng được cho mục tiêu "chạy bằng quyền người dùng".
- RocketBI chỉ *dùng* OAuth để đăng nhập (Google, …), chưa là *máy chủ cấp quyền* OAuth.
- web-v2 (React 19, Vite, Highcharts, TanStack Query, DI qua `app/di/DiContext`): `ChartRenderer` nhận
  `ChartWidget` + `VisualizationResponse`; `useWidgetData` lấy dữ liệu qua `QueryService` tiêm bằng DI; bộ lọc dashboard ở
  `features/dashboard/controls`.
- Tự host bằng `docker/docker-compose.yml` (`mysql`, `ssdb`, `rocket-bi-server`, `rocket-bi-web`). `rocket-bi-web` hiện
  là bản Vue v1; gateway gom về một domain chỉ có ở máy dev (`docker-compose.override.yml`, `nginx.conf`, không nằm
  trong git). Dự án này **chuyển bộ tự host sang web-v2** (quyết định của chủ dự án).
- Client trên web (claude.ai, ChatGPT) gọi MCP server từ máy chủ của nhà cung cấp: bản tự host muốn dùng với các client
  đó phải truy cập được từ internet (HTTPS). Client chạy trên máy người dùng (Claude Desktop/Code, VS Code) có thể gọi
  địa chỉ nội bộ. Đây là điều kiện vận hành của khách, ghi vào tài liệu cài đặt.

## Các cách đã cân nhắc

| Cách | Được | Mất | Kết luận |
|---|---|---|---|
| **A. Service MCP riêng bằng TypeScript** (container `rocket-bi-mcp`) gọi API RocketBI bằng token của người dùng | SDK MCP và MCP Apps chính thức là TypeScript, cập nhật sớm nhất; UI build cùng hệ với web-v2; server Scala chỉ thêm phần OAuth | Thêm một container; thêm một bước mạng; phải chuyển token | **Chọn** |
| B. Nhúng MCP vào server Scala (Java MCP SDK, route `/mcp`) | Một thứ để deploy | Chưa rõ Java SDK chạy ổn trên Finatra; MCP Apps ở Java đi sau; UI vẫn build từ web-v2 | Loại |
| C. Tự viết giao thức MCP | Không phụ thuộc SDK | Chuẩn thay đổi nhanh, tốn công theo | Loại |

Đăng nhập: cân nhắc dùng API key có sẵn (loại: cấp tổ chức, phá anti-goal 1), personal token mới (dán vào cấu hình
client — chỉ client cho cấu hình header mới dùng được, không phải trải nghiệm "Connect GitHub"), **OAuth do RocketBI cấp**
(chọn: chuẩn xác thực của MCP, mọi client hỗ trợ, theo từng user).

## Thiết kế

### Thành phần

```
AI client (Claude…) ──MCP/HTTPS──► rocket-bi-mcp (TS) ──HTTP + token user──► rocket-bi-server (Scala)
        │                              │ phục vụ ui://… (HTML)                    ├─ /semantic/*, /dashboards/*, /chart/query
        └─ iframe MCP App ◄────────────┘                                          └─ OAuth: authorize, token, consent
              │ gọi tool qua client (postMessage), không gọi thẳng RocketBI
```

- `mcp/` (thư mục mới ở gốc repo): service Node/TypeScript dùng SDK MCP chính thức + SDK MCP Apps. Không giữ trạng thái
  nghiệp vụ; mỗi request mang access token của người dùng và chuyển nguyên cho RocketBI.
- UI MCP App: một entry build riêng trong web-v2 (ví dụ `web-v2/src/mcp-app/`), build thành **HTML một file** để
  `rocket-bi-mcp` phục vụ dưới `ui://rocketbi/widget` và `ui://rocketbi/dashboard`. Dùng lại `ChartRenderer`, bộ lọc
  dashboard, theme; thay `QueryService` (qua DI) bằng bản gọi tool qua bridge của MCP Apps. Iframe **không** có token và
  không gọi thẳng RocketBI.
- Server Scala: thêm phần máy chủ cấp quyền OAuth; mọi API khác giữ nguyên.

### Tool

Tên và mô tả tool viết cho LLM đọc (rõ khi nào dùng). "AI" = LLM thấy và gọi được; "UI" = chỉ iframe gọi.

| Tool | Ai gọi | Làm gì | Trả về |
|---|---|---|---|
| `list_metrics` | AI | Danh mục metric `certified`: tên, mô tả, tên khác, format, hướng tốt/xấu, chỉ tiêu, dimension chia được | text + có cấu trúc (từ `/semantic/catalog`; `CatalogMetric` phải **thêm `targets`**) |
| `query_metrics` | AI | Metric × dimension × bộ lọc × khoảng thời gian | UI `widget` + dữ liệu có cấu trúc (bảng số) để AI đọc |
| `search_dashboards` | AI | Tìm dashboard người dùng xem được theo tên | danh sách id, tên, đường dẫn |
| `show_dashboard` | AI | Mở một dashboard | UI `dashboard` + với mỗi widget: tên, loại chart, dữ liệu đang hiển thị theo bộ lọc mặc định của dashboard (cắt số dòng), và nếu widget gắn metric: tên metric, `direction`, **toàn bộ** `targets` kèm `grain`/hiệu lực. AI tự chọn chỉ tiêu khớp khoảng thời gian; server không quy đổi. Widget không gắn metric: chỉ tên + dữ liệu. *(quyết định của người thiết kế)* |
| `run_widget_query` | UI | Chạy lại truy vấn một widget **của dashboard** khi người dùng lọc trong `show_dashboard` | `VisualizationResponse` (từ `/chart/query`) |
| `save_widget` | UI (và AI khi người dùng bảo "lưu vào dashboard X") | Thêm widget vào dashboard có sẵn hoặc dashboard mới | id dashboard, id widget, link mở trên web |

- Kiểu hiển thị: **bảng, số KPI, đường, cột**. AI chọn kiểu qua tham số `chart_type` của `query_metrics`; người dùng
  đổi kiểu ngay trong iframe. Server dựng setting lưu được cho cả bốn kiểu (hiện `savableSetting` chỉ dựng
  `TableChartSetting`).
- Khoảng thời gian của câu hỏi ("doanh thu tháng 11") khi lưu trở thành **filter của chính widget** trên cột thời gian
  của metric (cố định 01/11–30/11), hiện trong phần filter của widget và sửa được ở đó. Bộ lọc ngày của dashboard vẫn áp
  thêm như với mọi widget hiện nay.
- Widget tạo từ `query_metrics` giữ **liên kết metric** (`MetricFunction`), không phải SQL đã mở rộng, để sửa metric thì
  widget đã lưu đổi theo.
- Lọc trong widget của `query_metrics`: iframe gọi lại chính `query_metrics` (đi qua `/semantic/query`) với bộ lọc mới,
  không dùng `run_widget_query`. Vì vậy số trong chat luôn cùng đường tính với lúc AI hỏi. *(quyết định của người
  thiết kế)*
- Truy vấn nhiều metric khác bảng gốc (`querySetting = None`) vẫn hiển thị và lọc được (dạng bảng) nhưng **không lưu
  được**: nút lưu tắt, kèm lý do; AI được gợi ý tách thành từng widget.
- Lưu vào dashboard có sẵn: chỉ dashboard người dùng có quyền sửa; widget mới đặt ở dưới cùng, không đụng layout widget
  khác.
- Số trong chat lấy từ cùng `/semantic/query` và `/chart/query` mà dashboard dùng (anti-goal 2).

### Đăng nhập (OAuth)

Theo phần xác thực của chuẩn MCP: `rocket-bi-mcp` là *resource server*, công bố metadata trỏ về RocketBI là
*authorization server*.

1. Client gọi MCP không có token → `401` + metadata.
2. Client đưa người dùng tới `GET /oauth/authorize` của RocketBI → nếu chưa đăng nhập thì trang đăng nhập web-v2 có sẵn →
   **trang đồng ý** mới trên web-v2: "*<tên client>* muốn truy cập RocketBI bằng tài khoản *<user>* của tổ chức *<org>*".
3. Người dùng đồng ý → code → client đổi lấy access token + refresh token ở `POST /oauth/token` (PKCE bắt buộc).
4. Access token gắn với **một user** và **giới hạn phạm vi**: `LoggedInUserParser` nhận ra nó là user đó (RLS và chia sẻ
   giữ nguyên), nhưng chỉ cho gọi danh sách route mà `rocket-bi-mcp` cần (đọc catalog, `/semantic/query`, đọc
   dashboard, `/chart/query`, tạo dashboard, thêm widget); route khác → 403 dù user là admin. Lưu token riêng (MySQL),
   không dùng phiên SSDB, để thu hồi theo từng client. *(quyết định của người thiết kế: token lộ không xoá được
   dashboard hay duyệt metric)*
5. Người dùng xem và thu hồi các client đã cấp quyền trong trang cá nhân trên web-v2.

Đăng ký client: hỗ trợ cách đăng ký mà các client lớn đang dùng theo bản chuẩn MCP hiện hành (đăng ký động và/hoặc
client ID metadata document) — builder chọn theo SDK và client thực tế lúc làm.

### Thứ tự làm (mỗi phần chạy và kiểm thử được riêng)

1. **`rocket-bi-mcp` + tool đọc, chưa có UI**, xác thực tạm bằng header `Authorization` = session id (cơ chế đã có) để
   thử với Claude Code/Desktop.
2. **OAuth** trong server Scala + trang đồng ý, trang thu hồi trên web-v2; bỏ cách tạm ở bước 1.
3. **UI widget**: entry MCP App trong web-v2, `query_metrics` trả UI, lọc trong chat, `save_widget`.
4. **UI dashboard**: `show_dashboard` với bộ lọc của dashboard.
5. Bộ tự host: image web-v2 thay `rocket-bi-web` v1, image `rocket-bi-mcp`, và một gateway **phát hành** (file mới,
   tách khỏi override cục bộ không nằm trong git) đưa web-v2, API server, `/oauth/*`, `/.well-known/*`, `/mcp` lên cùng
   một domain HTTPS; tài liệu cài đặt (URL công khai, cách thêm connector). Bước 2 cần gateway này để chạy thử OAuth đầu
   cuối, nên phần gateway làm sớm cùng bước 2.

## Để builder quyết định

- Thư viện HTTP và cấu trúc thư mục trong `mcp/`; cách build HTML một file (plugin Vite).
- Thời hạn access/refresh token; cách lưu token và client OAuth (theo mẫu repository MySQL có sẵn).
- Tên hiển thị, mô tả tool và hướng dẫn dành cho LLM.
- Giới hạn số dòng trả về cho AI trong dữ liệu có cấu trúc (tránh tràn ngữ cảnh).
