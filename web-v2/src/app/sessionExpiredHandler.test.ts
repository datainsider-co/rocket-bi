import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { clearSession as clearCookie, getSession, saveSession } from '@/core/session/session';
import { currentUserQueryKey } from '@/features/auth/current-user/currentUserQuery';
import { createSessionExpiredHandler, isOnShareLink, wasLoggedIn } from './sessionExpiredHandler';

/** `state` can change between calls, as the URL and the cookie do. */
function setup(initial: { session?: boolean; shareLink?: boolean } = {}) {
  const state = { session: true, shareLink: false, ...initial };
  const queryClient = new QueryClient();
  queryClient.setQueryData(['me'], { id: 1 });
  const clearSession = vi.fn<() => void>(() => {
    state.session = false;
  });
  const redirect = vi.fn<(href: string) => void>();
  const reload = vi.fn<() => void>();
  const handle = createSessionExpiredHandler({
    queryClient,
    clearSession,
    hasSession: () => state.session,
    isShareLink: () => state.shareLink,
    currentPath: () => '/dashboard/1?tab=a',
    redirect,
    reload
  });
  return { state, queryClient, clearSession, redirect, reload, handle };
}

describe('createSessionExpiredHandler', () => {
  it.each([true, false])('goes to login with the current path, session cookie present: %s', session => {
    const { queryClient, clearSession, redirect, reload, handle } = setup({ session });

    handle();

    expect(clearSession).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(['me'])).toBeUndefined();
    expect(redirect).toHaveBeenCalledWith('/login?redirect=%2Fdashboard%2F1%3Ftab%3Da');
    expect(reload).not.toHaveBeenCalled();
  });

  it('runs only once when many requests fail together', () => {
    const { clearSession, redirect, handle } = setup();

    handle();
    handle();
    handle();

    expect(clearSession).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledOnce();
  });

  it('drops the session on a share link and reloads it once, as a visitor', () => {
    const { queryClient, clearSession, redirect, reload, handle } = setup({ shareLink: true });

    handle();
    handle();

    expect(clearSession).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(['me'])).toBeUndefined();
    expect(reload).toHaveBeenCalledOnce();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('leaves a visitor on the share link, so the page shows the error', () => {
    const { queryClient, clearSession, redirect, reload, handle } = setup({ session: false, shareLink: true });

    handle();

    expect(clearSession).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(['me'])).toEqual({ id: 1 });
    expect(reload).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('still goes to login on another page after a visitor failure on a share link', () => {
    const { state, redirect, handle } = setup({ session: false, shareLink: true });
    handle();

    state.shareLink = false;
    handle();

    expect(redirect).toHaveBeenCalledOnce();
  });
});

describe('wasLoggedIn', () => {
  const withUser = () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(currentUserQueryKey, { userInfo: { username: 'root' } });
    return queryClient;
  };

  it('is true with a session cookie, before the user is loaded', () => {
    expect(wasLoggedIn(new QueryClient(), 'session-1')).toBe(true);
  });

  it('is true for a loaded user whose cookie is gone', () => {
    expect(wasLoggedIn(withUser(), undefined)).toBe(true);
  });

  it('is false for a visitor, who has neither', () => {
    expect(wasLoggedIn(new QueryClient(), undefined)).toBe(false);
  });
});

describe('isOnShareLink', () => {
  it.each([
    ['/dashboard/a-1', '?token=abc', true],
    ['/dashboard/a-1', '', false],
    ['/dashboard/a-1', '?token=', false],
    ['/mydata', '?token=abc', false]
  ])('%s%s: %s', (pathname, search, expected) => {
    expect(isOnShareLink({ pathname, search })).toBe(expected);
  });
});

describe('session expired on an open share link', () => {
  beforeEach(() => clearCookie());
  afterEach(() => clearCookie());

  /** The handler as `main.tsx` builds it, on a page just loaded with this query client. */
  function loadPage(queryClient: QueryClient) {
    const redirect = vi.fn<(href: string) => void>();
    const reload = vi.fn<() => void>();
    const handle = createSessionExpiredHandler({
      queryClient,
      clearSession: clearCookie,
      hasSession: () => wasLoggedIn(queryClient, getSession()),
      isShareLink: () => isOnShareLink({ pathname: '/dashboard/a-1', search: '?token=abc' }),
      currentPath: () => '/dashboard/a-1?token=abc',
      redirect,
      reload
    });
    return { redirect, reload, handle };
  }

  it('reloads once when the cookie is gone but a user was loaded, and not again after that', () => {
    saveSession('session-1', 60);
    const queryClient = new QueryClient();
    queryClient.setQueryData(currentUserQueryKey, { userInfo: { username: 'root' } });
    const page = loadPage(queryClient);
    clearCookie();

    page.handle();
    page.handle();

    expect(page.reload).toHaveBeenCalledOnce();
    expect(page.redirect).not.toHaveBeenCalled();

    // The reload starts with an empty cache and still no cookie.
    const reloaded = loadPage(new QueryClient());
    reloaded.handle();
    expect(reloaded.reload).not.toHaveBeenCalled();
    expect(reloaded.redirect).not.toHaveBeenCalled();
  });
});
