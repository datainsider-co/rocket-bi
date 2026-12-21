# RocketBI MCP — Phần 2: đăng nhập OAuth — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người dùng thêm RocketBI vào AI client chỉ bằng URL `…/mcp`. Client tự mở trang đăng nhập và trang đồng ý của
RocketBI, rồi chat bằng quyền của chính người đó, không phải dán session id. Người dùng thu hồi được từng client trên web-v2.

**Architecture:** Server Scala làm *authorization server* OAuth 2.1 (đăng ký động, mã + PKCE S256, refresh token xoay
vòng). Token là chuỗi ngẫu nhiên, DB chỉ lưu SHA-256 trong các bảng mới của schema `caas`. `DefaultUserSessionResolver`
nhận `Authorization: Bearer rbi_at_…` và dựng `LoginResponse` của đúng user đó, nên quyền, role và RLS giữ nguyên như
hôm nay. Một filter toàn cục chỉ cho token OAuth gọi đúng các route mà `mcp/` dùng. `rocket-bi-mcp` là *resource server*:
nó công bố metadata, trả 401 kèm `resource_metadata`, và chuyển token sang RocketBI. Trang đồng ý (`/oauth/authorize`) và
trang thu hồi (`/settings/connected-apps`) nằm trong web-v2. Một gateway phát hành gom web-v2, API, `/mcp` và
`/.well-known/*` về một domain.

**Tech Stack:** Server: Scala 2.12, Finatra 20.5, MySQL, ScalaTest. `mcp/`: Node 22, TypeScript, `@modelcontextprotocol/sdk`,
Vitest. web-v2: React 19, React Router, TanStack Query, antd 6, ky, Vitest + Testing Library. Gateway: nginx (templates
đọc biến môi trường).

**Spec:** `docs/superpowers/specs/2026-12-15-mcp-server-design.md`, mục "Đăng nhập (OAuth)" và bước 2, 5 của
"Thứ tự làm". Phần 1: `docs/superpowers/plans/2026-12-15-mcp-server-part1-tools.md`.

**Branch:** tách từ `feat/haonn/mcp-server-part1` (cần `mcp/` của Phần 1), hoặc từ `main` sau khi Phần 1 đã merge.

## Quyết định của người viết plan

Spec giao cho builder những điểm sau; plan chốt như dưới và mọi task theo đúng các giá trị này.

| Điểm | Chốt |
|---|---|
| Đăng ký client | Chỉ **đăng ký động** (RFC 7591), client công khai (`token_endpoint_auth_method = "none"`). Client ID metadata document để lần sau. |
| Redirect URI hợp lệ | `https://…`, hoặc `http://` tới `localhost`, `127.0.0.1`, `[::1]`. Tối đa 10 URI. URI loopback khớp **bỏ qua cổng** (RFC 8252 §7.3); URI khác phải khớp nguyên chuỗi. |
| Token | 32 byte ngẫu nhiên, base64url, có tiền tố `rbi_at_` (access) và `rbi_rt_` (refresh). Mã cấp quyền có tiền tố `rbi_code_`. DB chỉ lưu SHA-256 dạng hex. |
| Thời hạn | Mã: 60 giây, dùng một lần. Access: 1 giờ. Refresh: 30 ngày, **xoay vòng**: mỗi lần dùng thì xoá cái cũ và cấp cái mới. |
| Scope | Một scope là `mcp`. Client xin scope khác thì vẫn chỉ được `mcp`. |
| Audience | `resource` gửi lên (RFC 8707) phải bằng `mcp_oauth.resource` của server, nếu không có thì coi như bằng. |
| Endpoint ủy quyền | Là trang web-v2 `/oauth/authorize`, không phải route server. Trang gọi server để kiểm tra yêu cầu và cấp mã. |
| Cấu hình server | Khối mới `mcp_oauth` (khối `oauth` đã dùng cho đăng nhập Google). `issuer` lấy từ biến `ROCKETBI_PUBLIC_URL`, `resource` = `issuer + "/mcp"`. |
| Đường dẫn công khai | Gateway: `/api/*` → server (bỏ tiền tố), `/mcp` và `/.well-known/oauth-protected-resource*` → `rocket-bi-mcp`, `/.well-known/oauth-authorization-server` → server, còn lại → web-v2. |

## Global Constraints

- Mọi truy vấn và thao tác ghi chạy bằng quyền của chính người dùng; token gắn với **một user trong một tổ chức**.
- Token OAuth chỉ gọi được các route trong `OAuthRoutes.allowed`, các route khác trả 403, kể cả khi user là admin.
- Token, mã cấp quyền và `code_verifier` không bao giờ nằm trong log, thông điệp lỗi, nội dung tool trả về, hay URL ngoài
  `redirect_uri` của chính client.
- Session id qua cookie `ssid` hoặc header `Authorization` (không có `Bearer`) vẫn chạy như cũ cho web. `api_key` không đổi.
- Không đổi request/response của API cũ.
- Lỗi của `/oauth/token` và `/oauth/register` theo RFC 6749 §5.2 / RFC 7591 §3.2.2: HTTP 400 (401 với `invalid_client`),
  body `{"error": "...", "error_description": "..."}`.
- Bảng mới đặt trong `server/sql/caas.sql` (`CREATE TABLE IF NOT EXISTS`), như `caas.api_key`.
- Gateway phát hành là file **mới, có trong git**, khác tên với `docker/docker-compose.override.yml` và
  `docker/nginx.conf` cục bộ (hai file đó không được commit).
- Commit theo skill `/commit` của repo: không có dòng `Co-Authored-By`.

## Review Focus

1. `client_id` lạ, hoặc `redirect_uri` chưa đăng ký → trang đồng ý báo lỗi và **không** chuyển hướng đi đâu, vì chuyển
   tới một URI chưa kiểm tra là lỗ open redirect (Task 2, Task 6).
2. Dùng lại một mã, hoặc gửi sai `code_verifier` → `invalid_grant` và mã đó không còn dùng được nữa (Task 2).
3. Gửi lại refresh token cũ sau khi đã xoay vòng → `invalid_grant` (Task 2).
4. User bị khoá, hoặc bị xoá khỏi tổ chức sau khi đã cấp quyền → lần gọi tiếp theo trả 401, không chạy truy vấn (Task 4).
5. Thu hồi trong Connected apps → lần gọi MCP tiếp theo trả 401 ngay, không đợi access token hết hạn (Task 2, Task 7).

---

## File Structure

```
server/sql/caas.sql                                   # + oauth_client, oauth_code, oauth_token
server/conf/{local,development,production}.conf       # + mcp_oauth
server/src/main/scala/co/datainsider/caas/oauth/
  domain/OAuthModels.scala          # OAuthClient, AuthCode, OAuthToken, Grant, OAuthError, OAuthConfig
  domain/OAuthTokens.scala          # sinh token, băm, kiểm PKCE (pure)
  domain/RedirectUris.scala         # kiểm và so khớp redirect URI (pure)
  repository/OAuthRepository.scala  # trait + MySqlOAuthRepository
  service/OAuthService.scala        # register, check, approve, exchange, refresh, resolve, grants, revoke
  controller/OAuthController.scala  # metadata, register, token, authorize/check, authorize/approve, grants
  controller/OAuthRoutes.scala      # danh sách route token OAuth được gọi
  filter/OAuthRouteFilter.scala     # 403 với route ngoài danh sách
  module/OAuthModule.scala
server/src/main/scala/co/datainsider/caas/user_profile/controller/http/filter/parser/LoggedInUserParser.scala  # Bearer rbi_at_
server/src/main/scala/co/datainsider/bi/Server.scala   # + OAuthModule, OAuthRouteFilter, OAuthController
mcp/src/auth.ts                     # metadata tài nguyên, header 401 (pure)
mcp/src/server.ts, mcp/src/main.ts, mcp/src/rocketbi/client.ts, mcp/README.md
web-v2/src/core/oauth/OAuthService.ts           # check, approve, listGrants, revoke
web-v2/src/features/oauth/
  authorize/authorize.utils.ts      # đọc query, dựng URL từ chối (pure)
  authorize/OAuthConsentPage.tsx, OAuthConsentView.tsx
  connected-apps/ConnectedAppsPage.tsx, ConnectedAppsView.tsx
web-v2/src/app/router.tsx, web-v2/src/app/di/appModules.ts, web-v2/src/app/layout/header/headerMenuItems.tsx
docker/gateway/default.conf.template
docker/docker-compose.gateway.yml
docker/README.md                    # + mục "MCP và OAuth"
```

---

### Task 1: Bảng và repository OAuth

**Files:**
- Modify: `server/sql/caas.sql`
- Create: `server/src/main/scala/co/datainsider/caas/oauth/domain/OAuthModels.scala`,
  `server/src/main/scala/co/datainsider/caas/oauth/repository/OAuthRepository.scala`,
  `server/src/main/scala/co/datainsider/caas/oauth/module/OAuthModule.scala`
- Test: `server/src/test/scala/co/datainsider/caas/oauth/repository/OAuthRepositoryTest.scala`

**Interfaces:**
- Produces:
  - `case class OAuthClient(clientId: String, clientName: String, redirectUris: Seq[String], createdAt: Long)`
  - `case class AuthCode(codeHash: String, clientId: String, orgId: Long, username: String, redirectUri: String, codeChallenge: String, scope: String, resource: String, expiresAt: Long)`
  - `case class OAuthToken(tokenHash: String, kind: String /* "access" | "refresh" */, grantId: String, clientId: String, orgId: Long, username: String, scope: String, resource: String, expiresAt: Long, createdAt: Long)`
  - `case class Grant(clientId: String, clientName: String, grantedAt: Long, lastUsedAt: Option[Long])`
  - `trait OAuthRepository`: `insertClient(c: OAuthClient): Future[Unit]`, `getClient(clientId: String): Future[Option[OAuthClient]]`,
    `insertCode(c: AuthCode): Future[Unit]`, `takeCode(codeHash: String): Future[Option[AuthCode]]` (đọc và xoá trong
    một transaction), `insertTokens(tokens: Seq[OAuthToken]): Future[Unit]`, `getToken(tokenHash: String): Future[Option[OAuthToken]]`,
    `deleteToken(tokenHash: String): Future[Boolean]`, `touchGrant(grantId: String, at: Long): Future[Unit]`,
    `listGrants(orgId: Long, username: String): Future[Seq[Grant]]`, `deleteGrants(orgId: Long, username: String, clientId: String): Future[Int]`

- [ ] **Step 1: Viết test thất bại** — `OAuthRepositoryTest extends DataInsiderIntegrationTest` (như `ApiKeyRepositoryTest`):
  - `insertClient` rồi `getClient` trả lại đúng client, `redirectUris` giữ thứ tự.
  - `takeCode` lần đầu trả mã, lần thứ hai trả `None`.
  - `insertTokens(Seq(access, refresh))` cùng `grantId`; `deleteGrants(org, user, clientId)` trả `2`, sau đó `getToken` của cả
    hai là `None`; token của client khác vẫn còn.
  - `listGrants` trả một dòng cho mỗi client còn token, kèm `clientName`; `lastUsedAt` là giá trị `touchGrant` mới nhất.
- [ ] **Step 2: Chạy** `mvn -o -Dtest=OAuthRepositoryTest test -DtrackingFilename=none` (trong `server/`) → FAIL.
- [ ] **Step 3: Viết.** Ba bảng trong `caas.sql`:
  - `oauth_client(client_id varchar(64) PK, client_name varchar(255), redirect_uris text /* JSON */, created_at bigint)`
  - `oauth_code(code_hash char(64) PK, client_id, organization_id, username, redirect_uri text, code_challenge varchar(128), scope, resource varchar(512), expires_at bigint)`
  - `oauth_token(token_hash char(64) PK, kind varchar(16), grant_id varchar(64), client_id, organization_id, username, scope, resource varchar(512), expires_at bigint, created_at bigint, last_used_at bigint null)`
    với index `(organization_id, username, client_id)` và `(grant_id)`.

  `MySqlOAuthRepository(client: JdbcClient)` theo mẫu `MySqlColumnSemanticRepository`. `OAuthModule` cung cấp repository
  với `@Named("mysql")`.
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit**.

### Task 2: Luật OAuth trong `OAuthService`

**Files:**
- Create: `server/src/main/scala/co/datainsider/caas/oauth/domain/OAuthTokens.scala`,
  `server/src/main/scala/co/datainsider/caas/oauth/domain/RedirectUris.scala`,
  `server/src/main/scala/co/datainsider/caas/oauth/service/OAuthService.scala`
- Modify: `OAuthModels.scala` (+ `OAuthError`, `OAuthConfig`, các request/response), `OAuthModule.scala`
- Test: `server/src/test/scala/co/datainsider/caas/oauth/domain/{OAuthTokensTest,RedirectUrisTest}.scala`,
  `server/src/test/scala/co/datainsider/caas/oauth/service/OAuthServiceTest.scala`

**Interfaces:**
- Consumes: `OAuthRepository` (Task 1).
- Produces:
  - `case class OAuthConfig(issuer: String, resource: String, apiPrefix: String, codeTtlMs: Long, accessTtlMs: Long, refreshTtlMs: Long)`
  - `case class OAuthError(error: String, description: String, status: Int = 400) extends Exception(description)`
  - `object OAuthTokens`: `newToken(prefix: String): String`, `sha256Hex(s: String): String`,
    `verifyPkce(verifier: String, challenge: String): Boolean` (S256: base64url không đệm của SHA-256)
  - `object RedirectUris`: `validate(uris: Seq[String]): Either[String, Seq[String]]`, `matches(registered: String, given: String): Boolean`
  - `case class AuthorizeParams(clientId: String, redirectUri: String, codeChallenge: String, codeChallengeMethod: String, scope: Option[String], resource: Option[String])`
  - `case class TokenResponse(accessToken: String, tokenType: String /* "Bearer" */, expiresIn: Long /* giây */, refreshToken: String, scope: String)`
  - `case class OAuthPrincipal(orgId: Long, username: String, clientId: String, grantId: String)`
  - `trait OAuthService`:
    - `register(clientName: Option[String], redirectUris: Seq[String]): Future[OAuthClient]`
    - `check(p: AuthorizeParams): Future[OAuthClient]` (lỗi thì là `OAuthError`)
    - `approve(p: AuthorizeParams, orgId: Long, username: String): Future[String]` (trả mã thô)
    - `exchangeCode(clientId: String, code: String, redirectUri: String, verifier: String): Future[TokenResponse]`
    - `refresh(clientId: String, refreshToken: String): Future[TokenResponse]`
    - `resolveAccessToken(token: String): Future[Option[OAuthPrincipal]]`
    - `listGrants(orgId: Long, username: String): Future[Seq[Grant]]`
    - `revoke(orgId: Long, username: String, clientId: String): Future[Boolean]`
  - `class OAuthServiceImpl(repo: OAuthRepository, config: OAuthConfig, now: () => Long)`

- [ ] **Step 1: Viết test thất bại** cho phần pure:
  - `verifyPkce("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")` là `true`
    (cặp mẫu của RFC 7636 phụ lục B); đổi một ký tự thì `false`.
  - `newToken("rbi_at_")` bắt đầu bằng `rbi_at_`, phần sau dài 43 ký tự base64url; 1.000 lần sinh không trùng.
  - `validate`: nhận `https://claude.ai/api/mcp/auth_callback`, `http://localhost:54321/callback`, `http://127.0.0.1/cb`;
    từ chối `http://example.com/cb`, `javascript:alert(1)`, URI có `#fragment`, danh sách rỗng, danh sách 11 URI.
  - `matches("http://localhost:1/cb", "http://localhost:6274/cb")` là `true`;
    `matches("http://localhost:1/cb", "http://localhost:6274/other")` là `false`;
    `matches("https://a.com/cb", "https://a.com/cb?x=1")` là `false`.
- [ ] **Step 2: Viết test thất bại** cho `OAuthServiceTest`, dùng repository trong bộ nhớ và đồng hồ giả:
  - `check` với `client_id` lạ → `OAuthError("invalid_client", …)`; với `redirect_uri` chưa đăng ký → `OAuthError("invalid_request", …)`;
    với `code_challenge_method = "plain"` → `invalid_request`; với `resource = "https://other/mcp"` → `invalid_target`.
  - Luồng đủ: `register` → `approve` → `exchangeCode` trả access `rbi_at_…`, refresh `rbi_rt_…`, `expiresIn = 3600`, `scope = "mcp"`;
    `resolveAccessToken(access)` trả `OAuthPrincipal(org, user, clientId, grantId)`.
  - **Review Focus 2:** `exchangeCode` lần hai với cùng mã → `invalid_grant`. Sai verifier → `invalid_grant`, rồi gọi lại
    với verifier đúng vẫn `invalid_grant` (mã đã bị lấy ra). Mã quá 60 giây → `invalid_grant`. `redirectUri` khác lúc
    approve, hoặc `clientId` khác → `invalid_grant`.
  - **Review Focus 3:** `refresh(r1)` trả `r2` ≠ `r1`; `refresh(r1)` lần nữa → `invalid_grant`; `refresh(r2)` chạy được.
    Access token cũ vẫn dùng được tới khi hết hạn.
  - Access token quá 1 giờ → `resolveAccessToken` trả `None`. Gửi refresh token vào `resolveAccessToken` → `None`.
  - **Review Focus 5:** `revoke(org, user, clientId)` → `resolveAccessToken(access)` trả `None`, `refresh(r)` → `invalid_grant`.
  - `resolveAccessToken` gọi `touchGrant`, nên `listGrants` có `lastUsedAt`.
- [ ] **Step 3: Chạy** các suite → FAIL.
- [ ] **Step 4: Viết.** Mỗi grant (một lần approve) có một `grantId` (UUID) chung cho mọi access và refresh token sinh ra
  từ nó. `refresh` xoá refresh cũ và chèn cặp mới trong cùng grant. `register` sinh `clientId` dạng UUID; nếu thiếu
  `client_name` thì dùng host của redirect URI đầu tiên. `OAuthModule` đọc `OAuthConfig` từ khối `mcp_oauth` (Task 3).
- [ ] **Step 5: Chạy lại** → PASS.
- [ ] **Step 6: Commit**.

### Task 3: Endpoint OAuth và cấu hình

**Files:**
- Create: `server/src/main/scala/co/datainsider/caas/oauth/controller/OAuthController.scala`
- Modify: `server/conf/local.conf`, `server/conf/development.conf`, `server/conf/production.conf`,
  `server/src/main/scala/co/datainsider/bi/Server.scala`
- Test: `server/src/test/scala/co/datainsider/caas/oauth/controller/OAuthControllerTest.scala`

**Interfaces:**
- Consumes: `OAuthService`, `OAuthConfig` (Task 2).
- Produces (đường dẫn của server, gateway thêm `/api` phía trước, riêng `/.well-known` thì không):

| Route | Ai gọi | Vào | Ra |
|---|---|---|---|
| `GET /.well-known/oauth-authorization-server` | AI client | — | metadata RFC 8414 |
| `POST /oauth/register` | AI client | JSON `{client_name?, redirect_uris}` | 201 `{client_id, client_name, redirect_uris, token_endpoint_auth_method: "none", grant_types: ["authorization_code","refresh_token"], response_types: ["code"]}` |
| `POST /oauth/token` | AI client | **form-urlencoded** `grant_type`, `client_id`, `code`+`redirect_uri`+`code_verifier` hoặc `refresh_token` | `{access_token, token_type, expires_in, refresh_token, scope}`, header `Cache-Control: no-store` |
| `POST /oauth/authorize/check` | trang đồng ý (cần session) | JSON `AuthorizeParams` dạng snake_case | `{client_name, redirect_uri, username, organization_name}` |
| `POST /oauth/authorize/approve` | trang đồng ý (cần session) | như trên + `state?` | `{redirect_to}` = `redirect_uri` + `code` + `state` |
| `GET /oauth/grants` | Connected apps (cần session) | — | `[{client_id, client_name, granted_at, last_used_at}]` |
| `DELETE /oauth/grants/:client_id` | Connected apps (cần session) | — | `{success: true}` |

  Metadata: `issuer`; `authorization_endpoint = issuer + "/oauth/authorize"`; `token_endpoint = issuer + apiPrefix + "/oauth/token"`;
  `registration_endpoint = issuer + apiPrefix + "/oauth/register"`; `response_types_supported: ["code"]`;
  `grant_types_supported: ["authorization_code", "refresh_token"]`; `code_challenge_methods_supported: ["S256"]`;
  `token_endpoint_auth_methods_supported: ["none"]`; `scopes_supported: ["mcp"]`.

  Cấu hình (giống nhau ở ba file, chỉ khác giá trị mặc định của `issuer`):
  ```hocon
  mcp_oauth {
    issuer = "http://localhost:8000"
    issuer = ${?ROCKETBI_PUBLIC_URL}
    api_prefix = "/api"
    code_ttl_ms = 60000
    access_token_ttl_ms = 3600000
    refresh_token_ttl_ms = 2592000000
  }
  ```

- [ ] **Step 1: Viết test thất bại** (`FeatureTest`, theo mẫu `SemanticControllerTest`):
  - metadata có đúng các giá trị trên với `issuer = "http://localhost:8000"`.
  - `POST /oauth/register` với redirect `http://evil.com/cb` → 400 `{"error": "invalid_redirect_uri"}`.
  - `/oauth/token` nhận body form; `grant_type=password` → 400 `unsupported_grant_type`; thiếu `code_verifier` → 400 `invalid_request`.
  - Luồng đủ qua HTTP: register → check (có session) → approve trả `redirect_to` bắt đầu bằng redirect URI, có `code=` và
    `state=xyz` → token → `GET /oauth/grants` có client đó → `DELETE` → danh sách rỗng.
  - `check`, `approve`, `grants` khi không có session → 401.
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Viết.** Ánh xạ `OAuthError` sang body RFC trong controller (không dùng exception mapper chung, vì mapper
  đó trả định dạng lỗi riêng của RocketBI). `approve` lấy org và user từ session (`request.getOrganizationId()`,
  `request.currentUsername`). `check` trả thêm tên tổ chức (`request.currentOrganization`). Thêm `OAuthModule` vào
  `modules` và `.add[OAuthController]` vào `Server.scala`, không qua `LicenseFilter`.
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit**.

### Task 4: Server nhận token OAuth, chỉ cho gọi route của MCP

**Files:**
- Create: `server/src/main/scala/co/datainsider/caas/oauth/controller/OAuthRoutes.scala`,
  `server/src/main/scala/co/datainsider/caas/oauth/filter/OAuthRouteFilter.scala`
- Modify: `server/src/main/scala/co/datainsider/caas/user_profile/controller/http/filter/parser/LoggedInUserParser.scala`,
  `server/src/main/scala/co/datainsider/bi/Server.scala`
- Test: `server/src/test/scala/co/datainsider/caas/oauth/OAuthAccessTest.scala`,
  `server/src/test/scala/co/datainsider/caas/oauth/controller/OAuthRoutesTest.scala`

**Interfaces:**
- Consumes: `OAuthService.resolveAccessToken` (Task 2).
- Produces:
  - `UserContext.OAuthPrincipalField = Request.Schema.newField[Option[OAuthPrincipal]]`, đặt khi request được xác thực bằng token OAuth.
  - `object OAuthRoutes { val allowed: Seq[(String, Regex)]; def isAllowed(method: String, path: String): Boolean }`, danh sách:
    `GET /semantic/catalog`, `POST /semantic/query`, `POST /chart/query`, `GET /directories/root`,
    `POST /directories/dashboards/search`, `GET /dashboards/\d+`, `POST /dashboards/create`, `POST /dashboards/\d+/widgets/create`.

- [ ] **Step 1: Viết test thất bại**:
  - `OAuthRoutesTest`: tám route trên được phép; `PUT /semantic/columns`, `POST /semantic/metrics/certify`,
    `GET /oauth/grants`, `POST /oauth/authorize/approve`, `DELETE /dashboards/5`, `GET /dashboards/5/../../admin` không được phép.
  - `OAuthAccessTest` (`FeatureTest`, resolver thật nhưng caas giả): header `Authorization: Bearer <access của user A>` →
    `GET /semantic/catalog` 200 và request mang username A; `PUT /semantic/columns` → 403 dù A là admin;
    `GET /oauth/grants` → 403; access hết hạn → 401.
  - **Review Focus 4:** user A bị khoá (`isActive = false`), hoặc không còn trong tổ chức → `GET /semantic/catalog` trả 401.
  - Không có `Bearer`: header `Authorization: <session id>` và cookie `ssid` vẫn chạy như cũ.
  - Log của lần resolve thất bại không chứa token (bắt log bằng appender trong test).
- [ ] **Step 2: Chạy** → FAIL.
- [ ] **Step 3: Viết.** Trong `DefaultUserSessionResolver`: header khớp `^Bearer (rbi_at_\S+)$` thì gọi
  `resolveAccessToken`. Có principal thì dựng `LoginResponse` từ `userService.getUserInfo(orgId, username)`, profile
  (`UserProfileService.getUserProfile`) và tổ chức (`OrganizationService.getOrganization`), theo cách
  `AuthServiceImpl.toLoginResponse` làm. `session.value` là `"oauth:" + grantId` (không phải token). User không active,
  hoặc đọc user/profile lỗi (không còn trong tổ chức), thì trả `None`. Header `Bearer` mà không có tiền tố `rbi_at_` → `None`, không thử như session id. `OAuthRouteFilter`
  đứng ngay sau `LoggedInUserParser` trong `Server.scala`: có `OAuthPrincipalField` mà route không có trong `allowed` thì trả
  `InsufficientPermissionError("this token can only call RocketBI MCP routes")`.
- [ ] **Step 4: Chạy lại** suite mới và `SemanticControllerTest`, `ApiKeyControllerTest` → PASS.
- [ ] **Step 5: Commit**.

### Task 5: `rocket-bi-mcp` thành resource server

**Files:**
- Create: `mcp/src/auth.ts`, `mcp/src/auth.test.ts`
- Modify: `mcp/src/server.ts`, `mcp/src/server.test.ts`, `mcp/src/main.ts`, `mcp/src/rocketbi/client.ts`,
  `mcp/src/rocketbi/client.test.ts`, `mcp/README.md`

**Interfaces:**
- Produces:
  - `Config` thêm `publicUrl: string` (biến `MCP_PUBLIC_URL`, ví dụ `http://localhost:8000`) và `issuer: string`
    (biến `ROCKETBI_ISSUER`, mặc định bằng `publicUrl`).
  - `protectedResourceMetadata(config): { resource: string; authorization_servers: string[]; bearer_methods_supported: ['header']; scopes_supported: ['mcp'] }`
    với `resource = publicUrl + '/mcp'`.
  - `unauthorizedHeader(config): string` = `Bearer resource_metadata="<publicUrl>/.well-known/oauth-protected-resource"`.
  - `SESSION_INVALID` đổi thành `'RocketBI authorization expired or revoked, reconnect RocketBI in your AI client'`.

- [ ] **Step 1: Viết test thất bại**:
  - `GET /.well-known/oauth-protected-resource` và `GET /.well-known/oauth-protected-resource/mcp` → 200, JSON bằng
    `protectedResourceMetadata`.
  - `POST /mcp` không có token → 401, header `WWW-Authenticate` bằng `unauthorizedHeader`.
  - `RocketBiClient` gửi `Authorization: Bearer <token>` (không còn gửi token trần); RocketBI trả 401 → lỗi `SESSION_INVALID`,
    trong thông điệp không có token.
- [ ] **Step 2: Chạy** `pnpm test` (trong `mcp/`) → FAIL.
- [ ] **Step 3: Viết.** `main.ts` thoát kèm thông báo nếu thiếu `MCP_PUBLIC_URL`. README: thay mục "Try it with Claude Code"
  bằng `claude mcp add --transport http rocketbi http://localhost:8000/mcp` (không có header), rồi `/mcp` → Authenticate;
  bỏ hướng dẫn copy cookie `ssid`.
- [ ] **Step 4: Chạy lại** `pnpm test && pnpm build` → PASS.
- [ ] **Step 5: Commit**.

### Task 6: Trang đồng ý trên web-v2

**Files:**
- Create: `web-v2/src/core/oauth/OAuthService.ts`, `web-v2/src/core/oauth/OAuthService.test.ts`,
  `web-v2/src/features/oauth/authorize/authorize.utils.ts`, `authorize.utils.test.ts`, `OAuthConsentPage.tsx`,
  `OAuthConsentView.tsx`, `OAuthConsentView.test.tsx`
- Modify: `web-v2/src/app/router.tsx`, `web-v2/src/app/di/appModules.ts`

**Interfaces:**
- Consumes: `POST oauth/authorize/check`, `POST oauth/authorize/approve`, `GET oauth/grants`, `DELETE oauth/grants/:id` (Task 3).
- Produces:
  - `interface AuthorizeRequest { clientId: string; redirectUri: string; codeChallenge: string; codeChallengeMethod: string; state?: string; scope?: string; resource?: string }`
  - `interface AuthorizeCheck { clientName: string; redirectUri: string; username: string; organizationName: string }`
  - `interface ConnectedApp { clientId: string; clientName: string; grantedAt: number; lastUsedAt?: number }`
  - `interface OAuthService { check(r: AuthorizeRequest): Promise<AuthorizeCheck>; approve(r: AuthorizeRequest): Promise<string /* redirect_to */>; listGrants(): Promise<ConnectedApp[]>; revoke(clientId: string): Promise<void> }`,
    token DI `OAuthService`, `OAuthModule` thêm vào `appModules`. Ánh xạ snake_case ⇄ camelCase **từng trường một** (không chuyển toàn cục).
  - `parseAuthorizeSearch(search: URLSearchParams): AuthorizeRequest | { error: string }`
  - `denyRedirect(redirectUri: string, state?: string): string` → `redirectUri` thêm `error=access_denied` và `state`.

- [ ] **Step 1: Viết test thất bại**:
  - `parseAuthorizeSearch`: thiếu `client_id`, `redirect_uri` hoặc `code_challenge`, hoặc `response_type` khác `code` →
    `{ error }`; đủ tham số → `AuthorizeRequest`.
  - `denyRedirect('http://localhost:1/cb?x=1', 's')` → `'http://localhost:1/cb?x=1&error=access_denied&state=s'`.
  - `OAuthService` (ky giả): gửi đúng khoá snake_case và đọc đúng phản hồi.
  - View: hiện "*Claude Code* wants to access RocketBI as *hello@gmail.com* in *Data Insider*", nút **Allow** và **Deny**;
    đang approve thì khoá cả hai nút.
  - **Review Focus 1:** `check` lỗi (client lạ, redirect chưa đăng ký) → view chỉ hiện thông báo lỗi, không có nút, và
    không gọi `navigate` hay `window.location.assign`.
- [ ] **Step 2: Chạy** `pnpm vitest run src/core/oauth src/features/oauth` → FAIL.
- [ ] **Step 3: Viết.** Route `/oauth/authorize` có `loader: requireSession` (chưa đăng nhập thì sang `/login?redirect=…`
  rồi quay lại với nguyên query), bọc trong `AuthLayout`. Allow → `approve` → `window.location.assign(redirect_to)`. Deny →
  `window.location.assign(denyRedirect(check.redirectUri, state))`, chỉ dùng sau khi `check` thành công. Trang là
  container mỏng; view thuần nhận props (skill `react-clean-code`).
- [ ] **Step 4: Chạy lại** → PASS; `pnpm typecheck && pnpm lint`.
- [ ] **Step 5: Commit**.

### Task 7: Trang Connected apps

**Files:**
- Create: `web-v2/src/features/oauth/connected-apps/ConnectedAppsPage.tsx`, `ConnectedAppsView.tsx`, `ConnectedAppsView.test.tsx`,
  `connectedAppsQueries.ts`
- Modify: `web-v2/src/app/router.tsx`, `web-v2/src/app/layout/header/headerMenuItems.tsx` (+ test của nó)

**Interfaces:**
- Consumes: `OAuthService.listGrants`, `OAuthService.revoke` (Task 6).
- Produces: route `/settings/connected-apps` trong `AppLayout`; mục menu Settings "Connected apps" nằm sau
  "Organization Settings".

- [ ] **Step 1: Viết test thất bại**:
  - View liệt kê tên client, ngày cấp quyền, lần dùng gần nhất ("Never used" nếu chưa dùng); danh sách rỗng thì hiện
    "No AI apps are connected to your account."
  - **Review Focus 5:** bấm **Revoke**, xác nhận trong hộp thoại → gọi `revoke(clientId)` một lần, xong thì dòng đó biến
    mất (invalidate query `['oauth', 'grants']`); bấm Huỷ thì không gọi.
  - Menu Settings có mục "Connected apps" trỏ tới `/settings/connected-apps`.
- [ ] **Step 2: Chạy** → FAIL. **Step 3: Viết.** **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit**.

### Task 8: Gateway phát hành, tài liệu và chạy thử đầu cuối

**Files:**
- Create: `docker/gateway/default.conf.template`, `docker/docker-compose.gateway.yml`
- Modify: `docker/README.md`, `mcp/README.md`

**Interfaces:**
- Consumes: mọi task trước.
- Produces: service `rocket-bi-release-gateway` (image `nginx`, cổng `${GATEWAY_PORT:-8000}`), upstream đọc từ biến
  `WEB_UPSTREAM`, `API_UPSTREAM`, `MCP_UPSTREAM`. Mặc định của Phần 2: web-v2 dev và `mcp/` chạy trên máy host
  (`host.docker.internal:5173`, `host.docker.internal:3100`), API là `rocket-bi-server:8080`. Phần 5 sẽ đổi sang image.

- [ ] **Step 1: Viết** template theo bảng "Đường dẫn công khai" ở đầu plan. Location cụ thể nhất đứng trước; `/api/` bỏ
  tiền tố; chuyển tiếp `Host`, `X-Forwarded-Proto` và `X-Forwarded-For`; tắt buffer cho `/mcp`.
- [ ] **Step 2: Kiểm tra** `docker compose -f docker/docker-compose.yml -f docker/docker-compose.gateway.yml config` không báo lỗi;
  `curl -s localhost:8000/.well-known/oauth-authorization-server` và `curl -s localhost:8000/.well-known/oauth-protected-resource`
  trả JSON có `issuer`/`resource` là `http://localhost:8000…`; `curl -si -X POST localhost:8000/mcp` → 401 có `resource_metadata`.
- [ ] **Step 3: Chạy thử với Claude Code** (server của nhánh có `ROCKETBI_PUBLIC_URL=http://localhost:8000`, `mcp/` có
  `MCP_PUBLIC_URL=http://localhost:8000`, `pnpm dev` của web-v2): `claude mcp add --transport http rocketbi http://localhost:8000/mcp`
  → `/mcp` → Authenticate → trình duyệt mở trang đăng nhập rồi trang đồng ý → Allow → hỏi "which metrics are there?"
  ra đủ metric đã certify. Thu hồi trong Connected apps → câu hỏi tiếp theo báo phải kết nối lại.
- [ ] **Step 4: Viết tài liệu** trong `docker/README.md`, mục "MCP và OAuth": đặt `ROCKETBI_PUBLIC_URL` và `MCP_PUBLIC_URL` bằng URL
  công khai; client trên web (claude.ai, ChatGPT) cần URL HTTPS truy cập được từ internet (đặt TLS phía trước gateway);
  client trên máy người dùng gọi được `http://localhost`. Ghi bảng kết quả chạy thử vào cuối `mcp/README.md`.
- [ ] **Step 5: Commit**.
