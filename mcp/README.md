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
