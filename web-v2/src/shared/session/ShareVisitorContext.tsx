import { createContext, use, useMemo, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { getSession, getShareToken, isShareVisitor } from '@/core/session/session';

export interface ShareVisitor {
  readonly tokenId: string;
}

/** `undefined` by default, so hooks that ask (`useCurrentUser`) also run without the provider, or a router. */
const ShareVisitorContext = createContext<ShareVisitor | undefined>(undefined);

/** Tells the pages a share link opens whether they are shown to a visitor. The session is read once per URL query. */
export function ShareVisitorProvider({ children }: { children: ReactNode }) {
  const { search } = useLocation();
  const visitor = useMemo((): ShareVisitor | undefined => {
    const tokenId = getShareToken(search);
    return tokenId !== undefined && isShareVisitor(search, getSession()) ? { tokenId } : undefined;
  }, [search]);
  return <ShareVisitorContext value={visitor}>{children}</ShareVisitorContext>;
}

/** Who opened a share link without logging in, with the link's token; `undefined` for a logged-in user. */
export function useShareVisitor(): ShareVisitor | undefined {
  return use(ShareVisitorContext);
}
