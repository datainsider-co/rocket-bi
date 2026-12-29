import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { matchRoutes } from 'react-router';
import type { LoaderFunctionArgs, RouteObject } from 'react-router';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { isShareLinkPath } from './routeGuards';
import { appRoutes } from './router';

// Pages behind a flag need the guard too.
vi.mock('@/app/featureFlags', () => ({ featureFlags: { ingestion: true } }));

interface Page {
  route: RouteObject;
  /** Example paths of the page; two when its last param is optional. */
  paths: string[];
}

function joinPath(parent: string, path = ''): string {
  if (!path) return parent;
  return path.startsWith('/') ? path : `${parent}/${path}`;
}

/** `/mydata/:name?` → `/mydata` and `/mydata/a-1`. */
function examplePaths(pattern: string): string[] {
  const fill = (path: string) => path.replace(/:\w+/g, 'a-1').replace('*', 'no-such-page') || '/';
  const withoutOptional = pattern.replace(/\/:\w+\?$/, '');
  return withoutOptional === pattern ? [fill(pattern)] : [fill(withoutOptional), fill(pattern.slice(0, -1))];
}

/** Every page in the route table: the routes without children. */
function pagesOf(routes: readonly RouteObject[], parent = ''): Page[] {
  return routes.flatMap(route => {
    const pattern = joinPath(parent, route.path);
    return route.children ? pagesOf(route.children, pattern) : [{ route, paths: examplePaths(pattern) }];
  });
}

/** Whether a loader on the page or above it sends the current user to login. */
function goesToLogin(path: string, search: string): boolean {
  const request = new Request(`http://app.test${path}${search}`);
  return (matchRoutes(appRoutes, path) ?? []).some(({ route, params }) => {
    if (typeof route.loader !== 'function') return false;
    const result: unknown = route.loader({ request, params } as unknown as LoaderFunctionArgs);
    return result instanceof Response && /^\/login(\?|$)/.test(result.headers.get('Location') ?? '');
  });
}

const PUBLIC_PATHS = ['/login', '/forgot-password'];
const SHARE_LINK_PATHS = ['/embedded/dashboard/a-1', '/shared/a-1', '/dashboard/a-1'];

describe('route table without a session', () => {
  const pages = pagesOf(appRoutes);
  const allPaths = pages.flatMap(page => page.paths);
  const openPaths = (search: string) => allPaths.filter(path => !goesToLogin(path, search)).toSorted();

  beforeEach(() => clearSession());

  it('is walked completely: every example path opens the page it was made from', () => {
    const mismatched = pages.flatMap(({ route, paths }) =>
      paths.filter(path => matchRoutes(appRoutes, path)?.at(-1)?.route !== route)
    );
    expect(mismatched).toEqual([]);
    expect(allPaths).toEqual(
      expect.arrayContaining(['/', '/mydata', '/shared', '/data-ingestion/job', '/settings/organization', '/no-such-page'])
    );
  });

  it('opens only the login pages without a token', () => {
    expect(openPaths('')).toEqual(PUBLIC_PATHS.toSorted());
  });

  it('opens only the share links in addition with a token', () => {
    expect(openPaths('?token=abc')).toEqual([...PUBLIC_PATHS, ...SHARE_LINK_PATHS].toSorted());
  });

  it('agrees with isShareLinkPath, which the session-expired handler uses', () => {
    expect(allPaths.filter(isShareLinkPath).toSorted()).toEqual(SHARE_LINK_PATHS.toSorted());
  });
});

describe('router for a visitor', () => {
  beforeEach(() => clearSession());
  afterEach(() => clearSession());

  it.each([
    '/mydata?token=abc',
    '/shared?token=abc',
    '/shared/?token=abc',
    '/data-warehouse/query-editor?token=abc&adhoc=1',
    '/settings/organization?token=abc'
  ])('sends %s to login', async path => {
    const router = renderAppAt(path, fakeAuthenticationService());

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.search).toBe(`?redirect=${encodeURIComponent(path)}`);
  });

  it('opens a share link, and asks for login when leaving it for another page', async () => {
    const router = renderAppAt('/shared/a-1?token=abc', fakeAuthenticationService());
    await waitFor(() => expect(router.state.initialized).toBe(true));
    expect(router.state.location.pathname).toBe('/shared/a-1');

    await router.navigate('/shared?token=abc');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('asks for login when a share link loses its token', async () => {
    const router = renderAppAt('/shared/a-1?token=abc', fakeAuthenticationService());
    await waitFor(() => expect(router.state.initialized).toBe(true));
    expect(router.state.location.pathname).toBe('/shared/a-1');

    await router.navigate('/shared/b-2');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('opens a share link for a logged-in user without a token', async () => {
    saveSession('session-1', 60);
    const router = renderAppAt('/shared/a-1', fakeAuthenticationService());

    await waitFor(() => expect(router.state.initialized).toBe(true));
    expect(router.state.location.pathname).toBe('/shared/a-1');
  });
});
