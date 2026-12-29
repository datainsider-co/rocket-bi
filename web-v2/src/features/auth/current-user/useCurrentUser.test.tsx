import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { DiProvider } from '@/app/di/DiContext';
import { AuthenticationService } from '@/core/auth/AuthenticationService';
import { LoginResponse } from '@/core/auth/LoginResponse';
import { createContainer } from '@/core/di/Container';
import { clearSession, saveSession } from '@/core/session/session';
import { ShareVisitorProvider } from '@/shared/session/ShareVisitorContext';
import { fakeAuthenticationService } from '../testing';
import { currentUserQueryKey } from './currentUserQuery';
import { useCurrentUser } from './useCurrentUser';

const ROOT = new LoginResponse({ user_profile: { username: 'root' } });

/** The hook on a share link, with a user left in the cache. */
function renderOnShareLink() {
  const service = fakeAuthenticationService();
  const container = createContainer([di => di.bindValue(AuthenticationService, service)]);
  const queryClient = new QueryClient();
  queryClient.setQueryData(currentUserQueryKey, ROOT);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DiProvider container={container}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/dashboard/a-1?token=abc']}>
          <ShareVisitorProvider>{children}</ShareVisitorProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </DiProvider>
  );
  return { service, user: renderHook(() => useCurrentUser(), { wrapper }).result.current.data };
}

describe('useCurrentUser', () => {
  beforeEach(() => clearSession());
  afterEach(() => clearSession());

  it('gives a visitor no user, even when one is still cached', () => {
    const { service, user } = renderOnShareLink();

    expect(user).toBeUndefined();
    expect(service.checkSession).not.toHaveBeenCalled();
  });

  it('gives a logged-in user themselves on a share link', () => {
    saveSession('session-1', 60);
    expect(renderOnShareLink().user).toBe(ROOT);
  });
});
