import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OAuthService } from '@/core/oauth/OAuthService';
import { saveSession, clearSession } from '@/core/session/session';
import { ApiError } from '@/shared/http/ApiError';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { LoginResponse } from '@/core/auth/LoginResponse';

const QUERY =
  'response_type=code&client_id=c1&redirect_uri=http%3A%2F%2Flocalhost%3A1%2Fcb%3Fx%3D1&code_challenge=abc&code_challenge_method=S256&state=s';
const PATH = `/oauth/authorize?${QUERY}`;
const CHECK = { clientName: 'Claude Code', redirectUri: 'http://localhost:1/cb?x=1', username: 'hello@gmail.com', organizationName: 'Data Insider' };

function fakeOAuthService(overrides: Partial<OAuthService> = {}): OAuthService {
  return {
    check: vi.fn<OAuthService['check']>(async () => CHECK),
    approve: vi.fn<OAuthService['approve']>(async () => 'http://localhost:1/cb?x=1&code=k&state=s'),
    listGrants: vi.fn<OAuthService['listGrants']>(async () => []),
    revoke: vi.fn<OAuthService['revoke']>(async () => {}),
    ...overrides
  };
}

function render(path: string, oauth: OAuthService) {
  return renderAppAt(path, fakeAuthenticationService({}, new LoginResponse()), [di => di.bindValue(OAuthService, oauth)]);
}

describe('OAuth consent page', () => {
  const assign = vi.fn<(url: string) => void>();
  const original = window.location;

  function stubLocation() {
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign } });
  }

  afterEach(() => {
    clearSession();
    assign.mockReset();
    Object.defineProperty(window, 'location', { configurable: true, value: original });
  });

  it('sends a visitor without a session to login and keeps the whole query for the way back', async () => {
    const router = render(PATH, fakeOAuthService());

    expect(await screen.findByRole('heading', { name: 'Welcome to RocketBI' })).toBeInTheDocument();
    const redirect = new URLSearchParams(router.state.location.search).get('redirect');
    expect(redirect).toBe(PATH);
  });

  it('allows: approves the request and goes to redirect_to', async () => {
    saveSession('s1', 60);
    stubLocation();
    const oauth = fakeOAuthService();
    render(PATH, oauth);

    await userEvent.click(await screen.findByRole('button', { name: 'Allow' }));

    expect(oauth.approve).toHaveBeenCalledWith({
      clientId: 'c1',
      redirectUri: 'http://localhost:1/cb?x=1',
      codeChallenge: 'abc',
      codeChallengeMethod: 'S256',
      state: 's'
    });
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('http://localhost:1/cb?x=1&code=k&state=s'));
  });

  it('denies: goes to the checked redirect uri with access_denied', async () => {
    saveSession('s1', 60);
    stubLocation();
    const oauth = fakeOAuthService();
    render(PATH, oauth);

    await userEvent.click(await screen.findByRole('button', { name: 'Deny' }));

    expect(assign).toHaveBeenCalledWith('http://localhost:1/cb?x=1&error=access_denied&state=s');
    expect(oauth.approve).not.toHaveBeenCalled();
  });

  it('shows the error and goes nowhere when the check fails', async () => {
    saveSession('s1', 60);
    stubLocation();
    const oauth = fakeOAuthService({
      check: vi.fn<OAuthService['check']>(async () => {
        throw new ApiError('x', 400, 'unknown', { cause: { data: { error: 'invalid_request', error_description: 'Unknown client' } } });
      })
    });
    render(PATH, oauth);

    expect(await screen.findByText('Unknown client')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
    expect(oauth.approve).not.toHaveBeenCalled();
  });

  it('shows an error without calling the server when the query is incomplete', async () => {
    saveSession('s1', 60);
    stubLocation();
    const oauth = fakeOAuthService();
    render('/oauth/authorize?response_type=code&client_id=c1', oauth);

    expect(await screen.findByText(/redirect_uri/)).toBeInTheDocument();
    expect(oauth.check).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });
});
