import { describe, expect, it, vi } from 'vitest';
import { HttpClientBuilder } from '@/shared/http/HttpClientBuilder';
import { HttpOAuthService } from './OAuthService';
import type { AuthorizeRequest } from './OAuthService';

function setup(reply: unknown) {
  const requests: { method: string; url: string; body: string }[] = [];
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async request => {
    requests.push({ method: request.method, url: request.url, body: await request.clone().text() });
    return Response.json(reply);
  });
  return { service: new HttpOAuthService(new HttpClientBuilder('http://api.test').withFetch(fetch).build()), requests };
}

const REQUEST: AuthorizeRequest = {
  clientId: 'c1',
  redirectUri: 'http://localhost:1/cb',
  codeChallenge: 'abc',
  codeChallengeMethod: 'S256',
  state: 's',
  scope: 'mcp',
  resource: 'https://x/mcp'
};

describe('HttpOAuthService', () => {
  it('checks a request with snake_case keys, without state, and reads the reply', async () => {
    const { service, requests } = setup({
      client_name: 'Claude Code',
      redirect_uri: 'http://localhost:1/cb',
      username: 'hello@gmail.com',
      organization_name: 'Data Insider'
    });

    const check = await service.check(REQUEST);

    expect(requests[0]).toMatchObject({ method: 'POST', url: 'http://api.test/oauth/authorize/check' });
    expect(JSON.parse(requests[0]?.body ?? '')).toEqual({
      client_id: 'c1',
      redirect_uri: 'http://localhost:1/cb',
      code_challenge: 'abc',
      code_challenge_method: 'S256',
      scope: 'mcp',
      resource: 'https://x/mcp'
    });
    expect(check).toEqual({
      clientName: 'Claude Code',
      redirectUri: 'http://localhost:1/cb',
      username: 'hello@gmail.com',
      organizationName: 'Data Insider'
    });
  });

  it('leaves out optional keys that are not set', async () => {
    const { service, requests } = setup({});
    const { state: _state, scope: _scope, resource: _resource, ...required } = REQUEST;

    await service.check(required);

    expect(Object.keys(JSON.parse(requests[0]?.body ?? ''))).toEqual([
      'client_id',
      'redirect_uri',
      'code_challenge',
      'code_challenge_method'
    ]);
  });

  it('approves with state and returns redirect_to', async () => {
    const { service, requests } = setup({ redirect_to: 'http://localhost:1/cb?code=x&state=s' });

    const redirectTo = await service.approve(REQUEST);

    expect(requests[0]).toMatchObject({ method: 'POST', url: 'http://api.test/oauth/authorize/approve' });
    expect(JSON.parse(requests[0]?.body ?? '')).toMatchObject({ client_id: 'c1', state: 's' });
    expect(redirectTo).toBe('http://localhost:1/cb?code=x&state=s');
  });

  it('lists grants, leaving last use unset when never used', async () => {
    const { service, requests } = setup([
      { client_id: 'c1', client_name: 'Claude Code', granted_at: 10, last_used_at: 20 },
      { client_id: 'c2', client_name: 'Other', granted_at: 5 }
    ]);

    const grants = await service.listGrants();

    expect(requests[0]).toMatchObject({ method: 'GET', url: 'http://api.test/oauth/grants' });
    expect(grants).toEqual([
      { clientId: 'c1', clientName: 'Claude Code', grantedAt: 10, lastUsedAt: 20 },
      { clientId: 'c2', clientName: 'Other', grantedAt: 5 }
    ]);
    expect('lastUsedAt' in (grants[1] ?? {})).toBe(false);
  });

  it('revokes one client, encoding its id', async () => {
    const { service, requests } = setup({ success: true });

    await service.revoke('a/b c');

    expect(requests[0]).toMatchObject({ method: 'DELETE', url: 'http://api.test/oauth/grants/a%2Fb%20c' });
  });
});
