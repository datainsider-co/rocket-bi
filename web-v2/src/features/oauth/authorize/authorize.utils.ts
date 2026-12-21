import { getPath } from '@/core/json/json';
import type { AuthorizeRequest } from '@/core/oauth/OAuthService';

const GENERIC_ERROR = 'This authorization request is not valid.';

/** An authorization request from the query the AI client opened, or why it cannot be used. */
export function parseAuthorizeSearch(search: URLSearchParams): AuthorizeRequest | { error: string } {
  if (search.get('response_type') !== 'code') return { error: 'response_type must be "code".' };
  for (const name of ['client_id', 'redirect_uri', 'code_challenge']) {
    if (!search.get(name)) return { error: `${name} is missing.` };
  }
  const request: AuthorizeRequest = {
    clientId: search.get('client_id') ?? '',
    redirectUri: search.get('redirect_uri') ?? '',
    codeChallenge: search.get('code_challenge') ?? '',
    codeChallengeMethod: search.get('code_challenge_method') || 'S256'
  };
  const state = search.get('state');
  const scope = search.get('scope');
  const resource = search.get('resource');
  if (state) request.state = state;
  if (scope) request.scope = scope;
  if (resource) request.resource = resource;
  return request;
}

/**
 * Where to send the browser when the user says no (RFC 6749 §4.1.2.1). `redirectUri` must be the one the server
 * confirmed in `check`, never the raw query.
 */
export function denyRedirect(redirectUri: string, state?: string): string {
  const url = new URL(redirectUri);
  url.searchParams.append('error', 'access_denied');
  if (state) url.searchParams.append('state', state);
  return url.toString();
}

/** The server's `error_description` (it sits on the HTTP error behind the `ApiError`), or a generic line. */
export function toConsentErrorMessage(error: unknown): string {
  const description = getPath(error instanceof Error ? error.cause : undefined, ['data', 'error_description']);
  return typeof description === 'string' && description ? description : GENERIC_ERROR;
}

/** Host (with port) of the redirect uri, shown so the user sees who receives the code; the uri itself if unparsable. */
export function redirectHost(redirectUri: string): string {
  try {
    return new URL(redirectUri).host || redirectUri;
  } catch {
    return redirectUri;
  }
}

/** True when the page runs inside a frame: the consent buttons must then not be offered (clickjacking). */
export function isFramed(win: { self: Window; top: Window | null }): boolean {
  return win.top !== win.self;
}
