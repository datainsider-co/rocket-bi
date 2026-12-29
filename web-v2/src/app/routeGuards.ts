import { matchPath, redirect, redirectDocument } from 'react-router';
import type { LoaderFunctionArgs } from 'react-router';
import { getSession, getShareToken } from '@/core/session/session';
import { toLoginHref, toSafeRedirect } from '@/features/auth/redirect.utils';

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

/**
 * Login and password pages: a logged-in user goes to `?redirect=` or home instead. With a full page load, as they may
 * have logged in from another tab while this one shows a share link as a visitor.
 */
export function redirectIfLoggedIn({ request }: LoaderFunctionArgs, hasSession: () => boolean = () => !!getSession()) {
  return hasSession() ? redirectDocument(toSafeRedirect(new URL(request.url).searchParams.get('redirect'))) : null;
}
