import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/http/ApiError';
import { denyRedirect, isFramed, parseAuthorizeSearch, redirectHost, toConsentErrorMessage } from './authorize.utils';

const VALID = 'response_type=code&client_id=c1&redirect_uri=http%3A%2F%2Flocalhost%3A1%2Fcb&code_challenge=abc&code_challenge_method=S256';

describe('parseAuthorizeSearch', () => {
  it('reads a complete request', () => {
    const search = new URLSearchParams(`${VALID}&state=s&scope=mcp&resource=https%3A%2F%2Fx%2Fmcp`);

    expect(parseAuthorizeSearch(search)).toEqual({
      clientId: 'c1',
      redirectUri: 'http://localhost:1/cb',
      codeChallenge: 'abc',
      codeChallengeMethod: 'S256',
      state: 's',
      scope: 'mcp',
      resource: 'https://x/mcp'
    });
  });

  it('leaves optional values unset when absent', () => {
    const request = parseAuthorizeSearch(new URLSearchParams(VALID));

    expect(request).toEqual({
      clientId: 'c1',
      redirectUri: 'http://localhost:1/cb',
      codeChallenge: 'abc',
      codeChallengeMethod: 'S256'
    });
    expect(Object.keys(request)).not.toContain('state');
  });

  it.each(['client_id', 'redirect_uri', 'code_challenge'])('reports a missing %s', name => {
    const search = new URLSearchParams(VALID);
    search.delete(name);

    expect(parseAuthorizeSearch(search)).toHaveProperty('error');
  });

  it('reports an empty required value', () => {
    const search = new URLSearchParams(VALID);
    search.set('client_id', '');

    expect(parseAuthorizeSearch(search)).toHaveProperty('error');
  });

  it.each([null, 'token'])('rejects response_type %s', responseType => {
    const search = new URLSearchParams(VALID);
    if (responseType === null) search.delete('response_type');
    else search.set('response_type', responseType);

    expect(parseAuthorizeSearch(search)).toHaveProperty('error');
  });

  it('defaults the challenge method to S256', () => {
    const search = new URLSearchParams(VALID);
    search.delete('code_challenge_method');

    expect(parseAuthorizeSearch(search)).toMatchObject({ codeChallengeMethod: 'S256' });
  });
});

describe('denyRedirect', () => {
  it('adds error and state to the redirect uri', () => {
    expect(denyRedirect('http://localhost:1/cb?x=1', 's')).toBe('http://localhost:1/cb?x=1&error=access_denied&state=s');
  });

  it('leaves state out when there is none', () => {
    expect(denyRedirect('https://app.test/cb', undefined)).toBe('https://app.test/cb?error=access_denied');
  });

  it('encodes state', () => {
    expect(denyRedirect('https://app.test/cb', 'a&b')).toBe('https://app.test/cb?error=access_denied&state=a%26b');
  });
});

describe('toConsentErrorMessage', () => {
  it('uses the description the server gave', () => {
    const error = new ApiError('x', 400, 'unknown', { cause: { data: { error: 'invalid_request', error_description: 'Unknown client' } } });

    expect(toConsentErrorMessage(error)).toBe('Unknown client');
  });

  it('falls back to a generic message', () => {
    expect(toConsentErrorMessage(new ApiError('x', 400, 'unknown'))).toBe('This authorization request is not valid.');
    expect(toConsentErrorMessage(new Error('boom'))).toBe('This authorization request is not valid.');
  });
});

describe('redirectHost', () => {
  it('is the host, with the port, of the redirect uri', () => {
    expect(redirectHost('https://claude.ai/api/mcp/auth_callback?x=1')).toBe('claude.ai');
    expect(redirectHost('http://localhost:33418/callback')).toBe('localhost:33418');
  });

  it('is the uri itself when it cannot be parsed', () => {
    expect(redirectHost('not a url')).toBe('not a url');
  });
});

describe('isFramed', () => {
  it('is false for a top-level window and true inside a frame', () => {
    const self = {} as Window;
    expect(isFramed({ self, top: self })).toBe(false);
    expect(isFramed({ self, top: {} as Window })).toBe(true);
  });

  it('is true when the top window is unknown', () => {
    expect(isFramed({ self: {} as Window, top: null })).toBe(true);
  });
});
