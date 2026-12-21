# rocket-bi-mcp

MCP server for RocketBI. AI clients (Claude, ChatGPT, VS Code, ...) connect to it and get five tools that read and
save RocketBI data as the signed-in user, with the same permissions they have on the web:

| Tool | What it does |
|---|---|
| `list_metrics` | Certified metrics: meaning, format, direction (whether up is good), targets, the tables and columns they can be grouped by |
| `query_metrics` | Metrics × dimensions × filters × time range, through `POST /semantic/query` (at most 200 rows returned) |
| `search_dashboards` | Dashboards the user can open whose name contains a word |
| `show_dashboard` | Each chart of a dashboard with its data (at most 50 rows), and the direction and targets of its metrics. The dashboard's own date and filter controls are **not** applied yet (`filters_applied: "widget_only"`) |
| `save_widget` | Adds a metric query as a chart (table, number, line, column) to an existing dashboard or a new one. The chart keeps its link to the metrics; a time range becomes a filter of the chart |

Each tool returns text (enough for clients that only read text) and the same data as `structuredContent`.

The server keeps no state: every `POST /mcp` request (Streamable HTTP, no session) carries
`Authorization: Bearer <access token>`, an OAuth token issued by RocketBI, and the token is passed on to RocketBI.
Without a token the answer is 401 with `WWW-Authenticate: Bearer resource_metadata="<MCP_PUBLIC_URL>/.well-known/oauth-protected-resource"`,
so an MCP client finds RocketBI's authorization server, signs the user in and asks for consent by itself. The metadata
(RFC 9728) is also served on `GET /.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/mcp`.
The token is never logged nor returned by a tool.

## Run

Needs Node 22.18 or later (it runs the TypeScript sources directly) and pnpm.

```bash
pnpm install
ROCKETBI_API_URL=http://localhost:8080 MCP_PUBLIC_URL=http://localhost:8000 pnpm dev
```

| Variable | Default | |
|---|---|---|
| `ROCKETBI_API_URL` | (required) | RocketBI API, e.g. `http://localhost:8080` |
| `ROCKETBI_WEB_URL` | `ROCKETBI_API_URL` | RocketBI web, used for the dashboard links in results |
| `MCP_PUBLIC_URL` | (required) | Public origin of this service, e.g. `http://localhost:8000`; the resource is `<MCP_PUBLIC_URL>/mcp` |
| `ROCKETBI_ISSUER` | `MCP_PUBLIC_URL` | Issuer of RocketBI's authorization server (`<issuer>/.well-known/oauth-authorization-server`) |
| `MCP_PORT` | `3100` | |

`GET /health` answers `ok`. `pnpm test` runs the tests, `pnpm build` type checks.

## Try it with Claude Code

1. Add the server, with no header:

   ```bash
   claude mcp add --transport http rocketbi http://localhost:8000/mcp
   ```

   `http://localhost:8000` assumes the release gateway (`docker/docker-compose.gateway.yml`, see "MCP and OAuth" in
   `docker/README.md`) in front of this service, RocketBI's server and web-v2. Without the gateway you cannot sign in, because the
   authorization server and the consent page must share the origin; with the gateway the service itself can run on any
   port (`MCP_PORT`, matched by `MCP_UPSTREAM`).

2. In Claude Code run `/mcp`, choose `rocketbi` and Authenticate. The browser opens RocketBI's sign-in and consent
   pages; after you approve, Claude Code can use the tools as you.
3. Ask, for example: "which metrics are there?", "revenue by region in November 2017", "save it as a column chart
   to a new dashboard named MCP test", "is dashboard <name> on track?".

You can revoke the connection in RocketBI (Connected apps). Every `POST /mcp` first checks the token with RocketBI
(`GET /oauth/whoami`); an expired or revoked token gets HTTP 401 with `WWW-Authenticate: Bearer error="invalid_token",
resource_metadata=...`, so the client refreshes an expired access token by itself and, after a revoke, prompts you to
reconnect RocketBI (sign in again from the client's `/mcp` menu). If RocketBI cannot be reached the answer is 502.

Only certified metrics are visible: an admin certifies them on the Metrics page of web-v2 (or with
`POST /semantic/metrics/certify`).

## Tried on the local docker stack (2026-12-21)

Server from this branch on `:18090` (same MySQL and SSDB as the stack), this service on `:3100`, two certified metrics
on `sample_v2.sales`: `total_revenue` (targets 5,000,000 a month and 60,000,000 a year from 2017-01-01) and
`units_sold`.

| Step | Result |
|---|---|
| `list_metrics` | Both metrics, with direction, targets and the columns of `sample_v2.sales` |
| `query_metrics` revenue by region, 2017-11-01 to 2017-12-01 | Europe 682,303.67, the same as `SUM(total_revenue)` in MySQL; all-time totals match the "Revenue by region" chart of dashboard v2 Sample |
| `save_widget` as a column chart to a new dashboard "MCP test" | Dashboard and chart created; the stored setting references metric 1 and has the November range as an AND filter on `order_date`; web-v2 draws it as a column chart titled with the given title |
| `show_dashboard` on "MCP test" and on "v2 Sample" | Same 682,303.67 through `/chart/query`; KPI, column, line, pie and table charts read, with the metric's targets and direction |
| `save_widget` of two metrics as a number chart | Refused: "a number chart needs one metric and no dimension. Save them as separate widgets" |
| A wrong session id | "RocketBI session expired or invalid, sign in again"; the id is not in the log |

Not tried: a non-admin user, and a conversation in Claude Code itself (the steps were run over the MCP protocol).

## Gateway checks (2026-12-21)

Server from this branch (`ROCKETBI_PUBLIC_URL=http://localhost:8000`) on `:18091`, this service with
`MCP_PUBLIC_URL=http://localhost:8000` on `:3101`, web-v2 dev server on `:3000`, and the release gateway on `:8000`
(`docker compose -f docker/docker-compose.yml -f docker/docker-compose.gateway.yml config` reports no error).

| Request | Result |
|---|---|
| `GET localhost:8000/.well-known/oauth-authorization-server` | JSON with `issuer` `http://localhost:8000`, `token_endpoint` `http://localhost:8000/api/oauth/token`, PKCE `S256` |
| `GET localhost:8000/.well-known/oauth-protected-resource` and `.../oauth-protected-resource/mcp` | JSON with `resource` `http://localhost:8000/mcp` and `authorization_servers` `["http://localhost:8000"]` |
| `POST localhost:8000/mcp` with no token | 401, `WWW-Authenticate: Bearer resource_metadata="http://localhost:8000/.well-known/oauth-protected-resource"` |
| `POST localhost:8000/api/oauth/register` (loopback redirect URI) | 200 with a `client_id`, so `/api/` reaches the server with the prefix removed |
| `GET localhost:8000/api/oauth/grants` with no token | 401 from the server |
| `GET localhost:8000/`, `/oauth/authorize`, `/settings/connected-apps` | 200 from web-v2 |

Not tried by this check: the browser sign-in and consent with Claude Code, and revoking in Connected apps.
