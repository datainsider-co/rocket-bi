import type { IncomingMessage, ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { invalidTokenHeader, protectedResourceMetadata, unauthorizedHeader, type AuthConfig } from './auth.ts';
import { RocketBiClient, RocketBiError, SESSION_INVALID, type RocketBi } from './rocketbi/client.ts';
import { LIST_METRICS_DESCRIPTION, listMetrics } from './tools/listMetrics.ts';
import { QUERY_METRICS_DESCRIPTION, queryMetrics, queryShape } from './tools/queryMetrics.ts';
import { guard } from './tools/result.ts';
import { SAVE_WIDGET_DESCRIPTION, saveShape, saveWidget } from './tools/saveWidget.ts';
import { MAX_DASHBOARDS, SEARCH_DASHBOARDS_DESCRIPTION, searchDashboards } from './tools/searchDashboards.ts';
import { SHOW_DASHBOARD_DESCRIPTION, showDashboard } from './tools/showDashboard.ts';

export interface Config extends AuthConfig {
  /** RocketBI API, e.g. http://localhost:8080 */
  apiUrl: string;
  /** RocketBI web, for links in results */
  webUrl: string;
}

const MAX_BODY_BYTES = 1024 * 1024;

/** The MCP server of one request: every tool calls RocketBI as the user of that request. */
export function createServer(client: RocketBi, config: Config): McpServer {
  const server = new McpServer(
    { name: 'rocketbi', version: '0.1.0' },
    {
      instructions:
        'RocketBI answers questions about company data from certified metrics and dashboards. Call list_metrics ' +
        'before query_metrics. Save charts with save_widget only when the user asks.'
    }
  );
  const readOnly = { readOnlyHint: true, openWorldHint: false };

  server.registerTool(
    'list_metrics',
    {
      title: 'List metrics',
      description: LIST_METRICS_DESCRIPTION,
      inputSchema: { keyword: z.string().optional().describe('only metrics whose name, display name or synonym contains it') },
      annotations: readOnly
    },
    input => guard(() => listMetrics(client, input))
  );
  server.registerTool(
    'query_metrics',
    { title: 'Query metrics', description: QUERY_METRICS_DESCRIPTION, inputSchema: queryShape, annotations: readOnly },
    input => guard(() => queryMetrics(client, input))
  );
  server.registerTool(
    'search_dashboards',
    {
      title: 'Search dashboards',
      description: SEARCH_DASHBOARDS_DESCRIPTION,
      inputSchema: {
        keyword: z.string().describe('a word of the dashboard name'),
        limit: z.number().int().positive().optional().describe(`at most ${MAX_DASHBOARDS}`)
      },
      annotations: readOnly
    },
    input => guard(() => searchDashboards(client, config.webUrl, input))
  );
  server.registerTool(
    'show_dashboard',
    {
      title: 'Show dashboard',
      description: SHOW_DASHBOARD_DESCRIPTION,
      inputSchema: { dashboard_id: z.number().int().describe('id from search_dashboards') },
      annotations: readOnly
    },
    input => guard(() => showDashboard(client, config.webUrl, input))
  );
  server.registerTool(
    'save_widget',
    {
      title: 'Save widget',
      description: SAVE_WIDGET_DESCRIPTION,
      inputSchema: saveShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
    },
    input => guard(() => saveWidget(client, config.webUrl, input))
  );
  return server;
}

/** The bearer token of a request, or undefined. */
export function bearerToken(req: IncomingMessage): string | undefined {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '');
  return match?.[1]?.trim() || undefined;
}

/**
 * `POST /mcp`: Streamable HTTP without sessions, one server per request; `GET /health`. The token is checked with
 * RocketBI (`GET /oauth/whoami`) first, so an expired or revoked token gets HTTP 401; it is never logged.
 */
export function createHttpHandler(
  config: Config,
  makeClient: (token: string) => RocketBi = token => new RocketBiClient(config.apiUrl, token)
) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/health' && req.method === 'GET') return send(res, 200, 'ok');
    if ((path === '/.well-known/oauth-protected-resource' || path === '/.well-known/oauth-protected-resource/mcp') && req.method === 'GET') {
      return sendJson(res, 200, protectedResourceMetadata(config));
    }
    if (path !== '/mcp') return send(res, 404, 'not found');
    if (req.method !== 'POST') return sendRpcError(res, 405, 'Method not allowed: this server keeps no session, use POST');

    const token = bearerToken(req);
    if (!token) {
      res.setHeader('WWW-Authenticate', unauthorizedHeader(config));
      return sendRpcError(res, 401, 'Missing Authorization: Bearer <access token>, connect RocketBI in your AI client');
    }

    let body: unknown;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return sendRpcError(res, 400, 'Request body must be JSON-RPC');
    }

    const client = makeClient(token);
    try {
      await client.get('/oauth/whoami');
    } catch (e) {
      if (e instanceof RocketBiError && e.status === 401) {
        res.setHeader('WWW-Authenticate', invalidTokenHeader(config));
        return sendRpcError(res, 401, SESSION_INVALID);
      }
      console.error('token check failed:', e instanceof RocketBiError ? `HTTP ${e.status}` : 'RocketBI unreachable');
      return sendRpcError(res, 502, 'RocketBI is unavailable, try again later');
    }

    const server = createServer(client, config);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      console.error('mcp request failed:', e instanceof Error ? e.message : 'unknown error');
      if (!res.headersSent) sendRpcError(res, 500, 'Internal error');
    }
  };
}

function send(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { 'Content-Type': 'text/plain' }).end(text);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

function sendRpcError(res: ServerResponse, status: number, message: string): void {
  res
    .writeHead(status, { 'Content-Type': 'application/json' })
    .end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new Error('body too large');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}
