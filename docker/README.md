## Rocket-BI

### Installation

#### For new installation

Run RocketBI with our pre-built docker images.

Requirements:

+ docker engine 20.10.0 or later.
+ docker-compose v2.3.4 or later.

**1.** Get docker-compose.yml and configuration file:

```bash
wget https://raw.githubusercontent.com/datainsider-co/rocket-bi/main/docker/docker-compose.yml
```

**2.** Start RocketBI by run command:

```bash
docker-compose up -d
```

**3.** Open browser, go to [localhost:5050](http://localhost:5050), login with this
account: `hello@gmail.com/123456`

#### For existing installation

1. Checkout release note and breaking changes in [CHANGELOG.md](../rocket-bi-web/CHANGELOG.md).
2. [Optional] Backup your data in mysql database.
3. Run command for update docker images:

```bash
docker-compose pull
```

4. Run command for complete update RocketBI:

```bash
docker-compose up -d
```

### MCP and OAuth

AI clients (Claude Code, Claude, ChatGPT, VS Code, ...) connect to RocketBI with one URL, `<public url>/mcp`, and sign
in through RocketBI's own pages. Everything must be reachable from **one public origin**, so `docker-compose.gateway.yml`
adds a gateway (`rocket-bi-release-gateway`, nginx) in front of the pieces:

| Public path | Goes to |
|---|---|
| `/api/*` | `rocket-bi-server` (the `/api` prefix is removed) |
| `/mcp`, `/.well-known/oauth-protected-resource*` | `rocket-bi-mcp` (`mcp/`) |
| `/.well-known/oauth-authorization-server` | `rocket-bi-server` |
| everything else | web-v2 |

The upstreams are `host:port` values read from `WEB_UPSTREAM`, `API_UPSTREAM` and `MCP_UPSTREAM`. The defaults are
`host.docker.internal:3000` (the web-v2 dev server), `rocket-bi-server:8080` and `host.docker.internal:3100` (`mcp/`
running on the host), so processes on the host must listen on all interfaces (`pnpm dev --host 0.0.0.0` in `web-v2`).
The gateway listens on `GATEWAY_PORT` (default `8000`).

Set the public URL, the same value everywhere, with no trailing slash:

- `ROCKETBI_PUBLIC_URL` for `rocket-bi-server`: the issuer of the authorization server (`mcp_oauth.issuer`).
- `MCP_PUBLIC_URL` for `rocket-bi-mcp`: the origin of the resource (`<MCP_PUBLIC_URL>/mcp`). Also give it
  `ROCKETBI_API_URL` (the server, e.g. `http://localhost:8080`) and `ROCKETBI_WEB_URL` (the public URL).

OAuth needs a `rocket-bi-server` built from the branch with this feature: the published `:latest` image has no OAuth
endpoints yet (images are published later). `docker-compose.gateway.yml` sets `ROCKETBI_PUBLIC_URL` on
`rocket-bi-server` (default `http://localhost:8000`). To use your own build, run it yourself with the same variable
and point the gateway at it with `API_UPSTREAM=<host>:<port>` (a name the gateway container can resolve, for example a
container on the same docker network).

Start order: the gateway needs its API upstream to exist (nginx resolves names at startup), and compose starts
`rocket-bi-server` with it. `mcp/` and the web-v2 dev server run on the host, so start them yourself; they can be
started before or after the gateway.

```bash
docker compose -f docker-compose.yml -f docker-compose.gateway.yml up -d rocket-bi-release-gateway
(cd ../mcp && MCP_PUBLIC_URL=http://localhost:8000 ROCKETBI_API_URL=http://localhost:8080 \
  ROCKETBI_WEB_URL=http://localhost:8000 pnpm dev)
claude mcp add --transport http rocketbi http://localhost:8000/mcp
```

Clients that run in the browser or in the cloud (claude.ai, ChatGPT) need an HTTPS URL reachable from the internet:
terminate TLS in front of the gateway and use that URL for both variables. Clients on the user's own machine can use
`http://localhost`. Users see and revoke what they connected under Settings, Connected apps in RocketBI.
