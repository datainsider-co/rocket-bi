import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { clearSession, saveSession } from '@/core/session/session';
import { ShareVisitorProvider, useShareVisitor } from './ShareVisitorContext';

function visitorAt(path: string) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[path]}>
      <ShareVisitorProvider>{children}</ShareVisitorProvider>
    </MemoryRouter>
  );
  return renderHook(() => useShareVisitor(), { wrapper }).result.current;
}

describe('useShareVisitor', () => {
  beforeEach(() => clearSession());
  afterEach(() => clearSession());

  it('gives the token of a share link opened without a session', () => {
    expect(visitorAt('/dashboard/a-1?token=a%2Bb%2Fc%3D')).toEqual({ tokenId: 'a+b/c=' });
  });

  it('is undefined for a logged-in user, whatever the URL', () => {
    saveSession('session-1', 60);
    expect(visitorAt('/dashboard/a-1?token=abc')).toBeUndefined();
  });

  it('is undefined without a token', () => {
    expect(visitorAt('/dashboard/a-1?token=')).toBeUndefined();
  });

  it('is undefined outside a provider, with no router needed', () => {
    expect(renderHook(() => useShareVisitor()).result.current).toBeUndefined();
  });
});
