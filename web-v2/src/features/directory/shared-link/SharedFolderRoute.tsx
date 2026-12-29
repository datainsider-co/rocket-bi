import { Outlet } from 'react-router';
import { useShareVisitor } from '@/shared/session/ShareVisitorContext';
import { SharedFolderPage } from './SharedFolderPage';

/** `/shared/:name`: read-only for a share link's visitor, the directory shell and its listing for a user. */
export function SharedFolderRoute() {
  const visitor = useShareVisitor();
  return visitor ? <SharedFolderPage tokenId={visitor.tokenId} /> : <Outlet />;
}
