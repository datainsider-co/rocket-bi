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
  it.each([
    ['where they came from', '/login?redirect=%2Fshared%2Fsales-8%3Ftoken%3Da%252Bb', '/shared/sales-8?token=a%2Bb'],
    ['home without a redirect', '/login', '/'],
    ['home for a redirect to another site', '/login?redirect=%2F%2Fevil.test', '/']
  ])('sends a logged-in user %s', (_, path, location) => {
    const response = redirectIfLoggedIn(loaderArgs(`http://app.test${path}`), () => true);

    expect(response?.headers.get('Location')).toBe(location);
    // A full page load: what the page showed and cached for a visitor must not stay.
    expect(response?.headers.get('X-Remix-Reload-Document')).toBe('true');
  });

  it('shows the page without a session', () => {
    expect(redirectIfLoggedIn(loaderArgs('http://app.test/login?redirect=%2Fmydata'), () => false)).toBeNull();
  });
});
