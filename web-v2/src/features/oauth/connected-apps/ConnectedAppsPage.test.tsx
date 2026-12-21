import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginResponse } from '@/core/auth/LoginResponse';
import { OAuthService } from '@/core/oauth/OAuthService';
import type { ConnectedApp } from '@/core/oauth/OAuthService';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { ApiError } from '@/shared/http/ApiError';

const APPS: ConnectedApp[] = [
  { clientId: 'c1', clientName: 'Claude Code', grantedAt: 1_700_000_000_000, lastUsedAt: 1_700_000_100_000 },
  { clientId: 'c2', clientName: 'Cursor', grantedAt: 1_700_000_000_000 }
];

/** Behaves like the server: a revoked app is gone from the next listing. */
function fakeOAuthService(overrides: Partial<OAuthService> = {}) {
  let apps = APPS;
  const service: OAuthService = {
    check: vi.fn<OAuthService['check']>(),
    approve: vi.fn<OAuthService['approve']>(),
    listGrants: vi.fn<OAuthService['listGrants']>(async () => apps),
    revoke: vi.fn<OAuthService['revoke']>(async clientId => {
      apps = apps.filter(app => app.clientId !== clientId);
    }),
    ...overrides
  };
  return service;
}

function renderPage(oauth: OAuthService) {
  saveSession('s1', 60);
  return renderAppAt('/settings/connected-apps', fakeAuthenticationService({}, new LoginResponse()), [
    di => di.bindValue(OAuthService, oauth)
  ]);
}

async function clickRevoke(name: string) {
  await userEvent.click(within(await screen.findByRole('row', { name: new RegExp(name) })).getByRole('button', { name: `Revoke ${name}` }));
}

describe('Connected apps page', () => {
  afterEach(() => clearSession());

  it('revokes an app after confirming and drops its row', async () => {
    const oauth = fakeOAuthService();
    renderPage(oauth);

    await clickRevoke('Claude Code');
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revoke' }));

    await waitFor(() => expect(screen.queryByText('Claude Code')).not.toBeInTheDocument());
    expect(oauth.revoke).toHaveBeenCalledExactlyOnceWith('c1');
    expect(screen.getByText('Cursor')).toBeInTheDocument();
  });

  it('does not revoke when the confirm is cancelled', async () => {
    const oauth = fakeOAuthService();
    renderPage(oauth);

    await clickRevoke('Claude Code');
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(oauth.revoke).not.toHaveBeenCalled();
    expect(screen.getByText('Claude Code')).toBeInTheDocument();
  });

  it('keeps the row and shows the error when revoking fails', async () => {
    const oauth = fakeOAuthService({
      revoke: vi.fn<OAuthService['revoke']>(async () => Promise.reject(new ApiError('server down', 500, 'internal')))
    });
    renderPage(oauth);

    await clickRevoke('Cursor');
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Revoke' }));

    expect(await screen.findByText('server down')).toBeInTheDocument();
    expect(screen.getByText('Cursor')).toBeInTheDocument();
  });

  it('shows the empty message when nothing is connected', async () => {
    renderPage(fakeOAuthService({ listGrants: vi.fn<OAuthService['listGrants']>(async () => []) }));

    expect(await screen.findByText('No AI apps are connected to your account.')).toBeInTheDocument();
  });

  it('shows an error with Retry, not the empty message, when the list fails', async () => {
    let fail = true;
    const oauth = fakeOAuthService({
      listGrants: vi.fn<OAuthService['listGrants']>(async () =>
        fail ? Promise.reject(new ApiError('cannot list', 500, 'internal')) : APPS
      )
    });
    renderPage(oauth);

    expect(await screen.findByText('cannot list')).toBeInTheDocument();
    expect(screen.queryByText('No AI apps are connected to your account.')).not.toBeInTheDocument();
    const calls = vi.mocked(oauth.listGrants).mock.calls.length;

    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Claude Code')).toBeInTheDocument();
    expect(vi.mocked(oauth.listGrants).mock.calls.length).toBeGreaterThan(calls);
  });
});
