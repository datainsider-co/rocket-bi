import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConnectionService } from '@/core/connection/ConnectionService';
import { Permission, PermissionService } from '@/core/permission/PermissionService';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { fakeConnectionService, fakePermissionService } from '@/features/data-source/testing';

const SHARE_LINK = '/dashboard/v2-sample-1?token=a%2Bb&filters=%5B%5D';

describe('app layout for a visitor', () => {
  beforeEach(() => clearSession());
  afterEach(() => clearSession());

  it('shows the brand and Sign in only, and asks nothing that needs a login', async () => {
    const auth = fakeAuthenticationService();
    const connections = fakeConnectionService();
    const permissions = fakePermissionService([Permission.manageConnection]);
    renderAppAt(SHARE_LINK, auth, [
      di => {
        di.bindValue(ConnectionService, connections);
        di.bindValue(PermissionService, permissions);
      }
    ]);

    const signIn = await screen.findByRole('link', { name: 'Sign in' });
    const header = signIn.closest('header')!;
    expect(within(header).getByText('RocketBI')).toBeInTheDocument();
    // The brand doesn't link home, which needs a login.
    expect(within(header).getAllByRole('link')).toEqual([signIn]);
    expect(screen.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
    expect(auth.checkSession).not.toHaveBeenCalled();
    expect(permissions.isPermitted).not.toHaveBeenCalled();
    expect(connections.exists).not.toHaveBeenCalled();
  });

  it('signs in and comes back to the same link', async () => {
    const router = renderAppAt(SHARE_LINK, fakeAuthenticationService());

    await userEvent.click(await screen.findByRole('link', { name: 'Sign in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.search).toBe(`?redirect=${encodeURIComponent(SHARE_LINK)}`);
    // One history entry for the link, before and after signing in.
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('keeps the full header for a logged-in user on a share link', async () => {
    saveSession('session-1', 60);
    renderAppAt(SHARE_LINK, fakeAuthenticationService());

    expect(await screen.findByRole('button', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });
});
