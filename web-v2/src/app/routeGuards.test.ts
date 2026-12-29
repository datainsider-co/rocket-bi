import { describe, expect, it } from 'vitest';
import type { LoaderFunctionArgs } from 'react-router';
import { isShareLinkPath, redirectIfLoggedIn, requireSession, requireSessionOrShareToken } from './routeGuards';

function loaderArgs(url: string): LoaderFunctionArgs {
  return { request: new Request(url), params: {}, context: undefined } as unknown as LoaderFunctionArgs;
}

describe('requireSession', () => {
  it('lets the page load with a session', () => {
    expect(requireSession(loaderArgs('http://app.test/dashboard'), () => true)).toBeNull();
  });

  it('redirects to login with the current path', () => {
    const response = requireSession(loaderArgs('http://app.test/dashboard/1?tab=a'), () => false);

    expect(response?.status).toBe(302);
    expect(response?.headers.get('Location')).toBe('/login?redirect=%2Fdashboard%2F1%3Ftab%3Da');
  });

  it('redirects to plain /login from the home page', () => {
    expect(requireSession(loaderArgs('http://app.test/'), () => false)?.headers.get('Location')).toBe('/login');
  });
});

describe('requireSessionOrShareToken', () => {
  it('lets a visitor in with a share token', () => {
    expect(requireSessionOrShareToken(loaderArgs('http://app.test/dashboard/a-1?token=abc'), () => false)).toBeNull();
  });

  it('lets a logged-in user in without a token', () => {
    expect(requireSessionOrShareToken(loaderArgs('http://app.test/dashboard/a-1'), () => true)).toBeNull();
  });

  it.each([
    ['http://app.test/dashboard/a-1', '/login?redirect=%2Fdashboard%2Fa-1'],
    ['http://app.test/dashboard/a-1?token=', '/login?redirect=%2Fdashboard%2Fa-1%3Ftoken%3D']
  ])('redirects %s to login without a session', (url, location) => {
    const response = requireSessionOrShareToken(loaderArgs(url), () => false);

    expect(response?.status).toBe(302);
    expect(response?.headers.get('Location')).toBe(location);
  });
});

describe('isShareLinkPath', () => {
  it.each(['/dashboard/a-1', '/dashboard/a-1/', '/embedded/dashboard/a-1', '/shared/a-1'])('is true for %s', path => {
    expect(isShareLinkPath(path)).toBe(true);
  });

  it.each(['/', '/shared', '/shared/', '/dashboard', '/embedded/dashboard', '/mydata/a-1', '/shared/a-1/b', '/x/shared/a-1'])(
    'is false for %s',
    path => {
      expect(isShareLinkPath(path)).toBe(false);
    }
  );
});

describe('redirectIfLoggedIn', () => {
  it('sends a logged-in user home', () => {
    expect(redirectIfLoggedIn(() => true)?.headers.get('Location')).toBe('/');
  });

  it('shows the page without a session', () => {
    expect(redirectIfLoggedIn(() => false)).toBeNull();
  });
});
