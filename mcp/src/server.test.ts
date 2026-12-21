import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { protectedResourceMetadata, unauthorizedHeader } from './auth.ts';
import { createHttpHandler, type Config } from './server.ts';
import { FakeRocketBi, catalog } from './testing/fakeRocketBi.ts';

const config: Config = { apiUrl: 'http://rocket', webUrl: 'http://web', publicUrl: 'http://localhost:8000/', issuer: 'http://localhost:8000' };
let server: Server | undefined;
const tokens: string[] = [];

async function start(): Promise<string> {
  const fake = new FakeRocketBi({ 'GET /semantic/catalog': catalog });
  const handler = createHttpHandler(config, token => {
    tokens.push(token);
    return fake;
  });
  server = createHttpServer(handler);
  await new Promise<void>(resolve => server?.listen(0, resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(() => {
  server?.close();
  tokens.length = 0;
});

const rpc = (method: string, params: unknown = {}) => JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };

describe('HTTP', () => {
  it('answers a request without a token with 401 and the metadata location', async () => {
    const base = await start();
    const response = await fetch(`${base}/mcp`, { method: 'POST', headers, body: rpc('tools/list') });

    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBe(unauthorizedHeader(config));
    expect(await response.text()).not.toMatch(/session/i);
  });

  it.each(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'])(
    'serves the protected resource metadata on %s',
    async path => {
      const base = await start();
      const response = await fetch(`${base}${path}`);

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toMatch(/^application\/json/);
      expect(await response.json()).toEqual(protectedResourceMetadata(config));
    }
  );

  it('lists the five tools for a request with a token', async () => {
    const base = await start();
    const response = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { ...headers, Authorization: 'Bearer ssid-1' },
      body: rpc('tools/list')
    });

    expect(response.status).toBe(200);
    const json = (await response.json()) as { result: { tools: { name: string }[] } };
    expect(json.result.tools.map(t => t.name).sort()).toEqual([
      'list_metrics',
      'query_metrics',
      'save_widget',
      'search_dashboards',
      'show_dashboard'
    ]);
  });

  it('calls RocketBI with the token of the request', async () => {
    const base = await start();
    const response = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { ...headers, Authorization: 'Bearer ssid-2' },
      body: rpc('tools/call', { name: 'list_metrics', arguments: { keyword: 'gmv' } })
    });

    const json = (await response.json()) as { result: { structuredContent: { metrics: { name: string }[] } } };
    expect(json.result.structuredContent.metrics.map(m => m.name)).toEqual(['doanh_thu']);
    expect(tokens).toEqual(['ssid-2']);
  });

  it('answers health checks', async () => {
    const base = await start();
    const response = await fetch(`${base}/health`);
    expect(await response.text()).toBe('ok');
  });
});
