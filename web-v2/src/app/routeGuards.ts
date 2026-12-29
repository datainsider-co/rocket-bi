import { matchPath, redirect } from 'react-router';
import type { LoaderFunctionArgs } from 'react-router';
import { getSession, getShareToken } from '@/core/session/session';
import { DEFAULT_REDIRECT, toLoginHref } from '@/features/auth/redirect.utils';

function currentPath(request: Request): string {
  const url = new URL(request.url);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Pages behind login. Only checks that a session cookie exists; an expired one is caught by the first request
 * (401 → session-expired handler).
 */
export function requireSession({ request }: LoaderFunctionArgs, hasSession: () => boolean = () => !!getSession()) {
  return hasSession() ? null : redirect(toLoginHref(currentPath(request)));
}

/** The only pages a share token opens without a login. */
const SHARE_LINK_PATHS = ['/dashboard/:name', '/embedded/dashboard/:name', '/shared/:name'];

export function isShareLinkPath(pathname: string): boolean {
  return SHARE_LINK_PATHS.some(path => matchPath(path, pathname) !== null);
}

/**
 * Pages a share link opens (`isShareLinkPath`): a session or a token in the URL is enough. The server decides what the
 * token gives access to.
 */
export function requireSessionOrShareToken(args: LoaderFunctionArgs, hasSession?: () => boolean): Response | null {
  return getShareToken(new URL(args.request.url).search) ? null : requireSession(args, hasSession);
}

/** Login and password pages: a logged-in user goes home instead. */
export function redirectIfLoggedIn(hasSession: () => boolean = () => !!getSession()) {
  return hasSession() ? redirect(DEFAULT_REDIRECT) : null;
}
