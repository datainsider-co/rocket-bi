import { describe, expect, it, vi } from 'vitest';
import { RocketBiClient, RocketBiError, SESSION_INVALID } from './client.ts';

const respond = (status: number, body: string) => vi.fn<typeof fetch>(async () => new Response(body, { status }));

describe('RocketBiClient', () => {
  it('sends the token as a Bearer Authorization header', async () => {
    const fetchFn = respond(200, '[]');
    await new RocketBiClient('http://rocket/', 'abc', fetchFn).get('/semantic/catalog');

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('http://rocket/semantic/catalog');
    expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer abc');
  });

  it('posts JSON as is and parses the answer', async () => {
    const fetchFn = respond(200, '{"headers":["x"]}');
    const result = await new RocketBiClient('http://rocket', 'abc', fetchFn).post('/semantic/query', { metric_ids: [7] });

    expect(result).toEqual({ headers: ['x'] });
    expect(fetchFn.mock.calls[0]?.[1]?.body).toBe('{"metric_ids":[7]}');
  });

  it('reports an expired or revoked authorization without the token', async () => {
    const error = await new RocketBiClient('http://rocket', 'abc', respond(401, '{"message":"session abc is invalid"}'))
      .get('/semantic/catalog')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RocketBiError);
    expect((error as RocketBiError).status).toBe(401);
    expect((error as RocketBiError).message).toBe(SESSION_INVALID);
    expect((error as RocketBiError).message).not.toContain('abc');
  });

  it("keeps the server's status and message of other errors, with the token removed", async () => {
    const error = (await new RocketBiClient('http://rocket', 'abc', respond(403, '{"code":403,"message":"no permission for abc"}'))
      .post('/dashboards/5/widgets/create', {})
      .catch((e: unknown) => e)) as RocketBiError;

    expect(error.status).toBe(403);
    expect(error.message).toBe('no permission for ***');
  });

  it('reports a status when the error body is not JSON', async () => {
    const error = (await new RocketBiClient('http://rocket', 'abc', respond(502, '<html>bad gateway</html>'))
      .get('/semantic/catalog')
      .catch((e: unknown) => e)) as RocketBiError;

    expect(error.message).toBe('RocketBI request failed with HTTP 502');
  });
});
