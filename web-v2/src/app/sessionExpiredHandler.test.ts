import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createSessionExpiredHandler } from './sessionExpiredHandler';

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
