import type { QueryClient } from '@tanstack/react-query';
import { isShareLinkPath } from '@/app/routeGuards';
import { getShareToken } from '@/core/session/session';
import { currentUserQueryKey } from '@/features/auth/current-user/currentUserQuery';
import { toLoginHref } from '@/features/auth/redirect.utils';

interface SessionExpiredDeps {
  queryClient: QueryClient;
  clearSession: () => void;
  /** Whether the page was opened by a logged-in user (`wasLoggedIn`). */
  hasSession: () => boolean;
  /** Whether the current page was opened with a share token, so it also works without a session. */
  isShareLink: () => boolean;
  /** Path to come back to after logging in again. */
  currentPath: () => string;
  redirect: (href: string) => void;
  /** Loads the current URL again. */
  reload: () => void;
}

/**
 * Whether the page was opened by a logged-in user. The cookie usually expires before the first request fails, so a
 * loaded user counts too; a visitor never loads one.
 */
export function wasLoggedIn(queryClient: QueryClient, session: string | undefined): boolean {
  return !!session || queryClient.getQueryData(currentUserQueryKey) !== undefined;
}

/** Whether a share token opened the page: another page needs a login, whatever its query. */
export function isOnShareLink({ pathname, search }: Pick<Location, 'pathname' | 'search'>): boolean {
  return isShareLinkPath(pathname) && !!getShareToken(search);
}

/**
 * Runs once, however many requests fail with `not_authenticated` at the same time (a dashboard fires many queries).
 * A full page load to login also drops every piece of in-memory state.
 *
 * On a share link the page is loaded again instead, now as a visitor. A visitor's own failures (a revoked link) are left
 * to the page: reloading would loop.
 */
export function createSessionExpiredHandler({
  queryClient,
  clearSession,
  hasSession,
  isShareLink,
  currentPath,
  redirect,
  reload
}: SessionExpiredDeps): () => void {
  let handled = false;
  return () => {
    if (handled) return;
    const onShareLink = isShareLink();
    // Before `handled`: the visitor may go on to a page that needs a login.
    if (onShareLink && !hasSession()) return;
    handled = true;
    clearSession();
    queryClient.clear();
    if (onShareLink) reload();
    else redirect(toLoginHref(currentPath()));
  };
}
