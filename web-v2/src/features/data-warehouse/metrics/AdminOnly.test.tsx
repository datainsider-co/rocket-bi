import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { AppProviders } from '@/app/AppProviders';
import { AuthenticationService } from '@/core/auth/AuthenticationService';
import { LoginResponse } from '@/core/auth/LoginResponse';
import { createContainer } from '@/core/di/Container';
import { fakeAuthenticationService } from '@/features/auth/testing';
import { AdminOnly } from './AdminOnly';
import { anAdmin } from './testing';
import { useIsOrgAdmin } from './useIsOrgAdmin';

type CheckSession = AuthenticationService['checkSession'];

const NO_PERMISSION = "You don't have permission to edit metrics";

function RoleLabel() {
  return <p>{useIsOrgAdmin() ? 'is admin' : 'not admin'}</p>;
}

function setup(checkSession: CheckSession) {
  const container = createContainer([
    di => di.bindValue(AuthenticationService, fakeAuthenticationService({ checkSession: vi.fn<CheckSession>(checkSession) }))
  ]);
  render(
    <AppProviders queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })} container={container}>
      <RoleLabel />
      <AdminOnly>
        <p>the form</p>
      </AdminOnly>
    </AppProviders>
  );
}

describe('AdminOnly', () => {
  it('shows loading, not a refusal, until the user is known, then lets an admin in', async () => {
    let answer: (user: LoginResponse) => void = () => {};
    setup(() => new Promise(resolve => (answer = resolve)));

    expect(await screen.findByLabelText('Loading')).toBeInTheDocument();
    expect(screen.queryByText(NO_PERMISSION)).not.toBeInTheDocument();
    expect(screen.queryByText('the form')).not.toBeInTheDocument();
    expect(screen.getByText('not admin')).toBeInTheDocument();

    answer(anAdmin());

    expect(await screen.findByText('the form')).toBeInTheDocument();
    expect(screen.getByText('is admin')).toBeInTheDocument();
  });

  it('refuses a user without the admin role', async () => {
    setup(async () => new LoginResponse({ user_info: { username: 'ann', roles: [12] } }));

    expect(await screen.findByText(NO_PERMISSION)).toBeInTheDocument();
    expect(screen.queryByText('the form')).not.toBeInTheDocument();
    expect(screen.getByText('not admin')).toBeInTheDocument();
  });

  it('shows why the user could not be loaded, and tries again', async () => {
    const checkSession = vi
      .fn<CheckSession>()
      .mockRejectedValueOnce(new Error('server is down'))
      .mockResolvedValue(anAdmin());
    setup(checkSession);

    expect(await screen.findByText('server is down')).toBeInTheDocument();
    expect(screen.queryByText(NO_PERMISSION)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));

    expect(await screen.findByText('the form')).toBeInTheDocument();
  });
});
