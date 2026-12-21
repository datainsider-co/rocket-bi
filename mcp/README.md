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
`Authorization: Bearer <token>`, and the token is passed to RocketBI as its `Authorization` header. For now the
token is a **RocketBI session id**; OAuth replaces it later without changing the tools. The token is never logged nor
returned by a tool.

## Run

Needs Node 22.18 or later (it runs the TypeScript sources directly) and pnpm.

```bash
pnpm install
ROCKETBI_API_URL=http://localhost:8080 pnpm dev
```

| Variable | Default | |
|---|---|---|
| `ROCKETBI_API_URL` | (required) | RocketBI API, e.g. `http://localhost:8080` |
| `ROCKETBI_WEB_URL` | `ROCKETBI_API_URL` | RocketBI web, used for the dashboard links in results |
| `MCP_PORT` | `3100` | |

`GET /health` answers `ok`. `pnpm test` runs the tests, `pnpm build` type checks.

## Try it with Claude Code

1. Sign in to RocketBI on the web and copy the value of the `ssid` cookie (browser dev tools → Application → Cookies).
2. Add the server:

   ```bash
   claude mcp add --transport http rocketbi http://localhost:3100/mcp --header "Authorization: Bearer <ssid>"
   ```

3. Ask, for example: "which metrics are there?", "revenue by region in November 2017", "save it as a column chart
   to a new dashboard named MCP test", "is dashboard <name> on track?".

Only certified metrics are visible: an admin certifies them on the Metrics page of web-v2 (or with
`POST /semantic/metrics/certify`).
