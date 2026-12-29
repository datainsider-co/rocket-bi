import { Outlet, useMatches } from 'react-router';
import { Layout } from 'antd';
import { HeaderBar } from '@/app/layout/header/HeaderBar';
import { VisitorHeader } from '@/app/layout/header/VisitorHeader';
import { DataSourceSetup } from '@/features/data-source/setup/DataSourceSetup';
import { ShareVisitorProvider, useShareVisitor } from '@/shared/session/ShareVisitorContext';

/** Set on a route's `handle` to change how the shell lays it out. */
export interface AppRouteHandle {
  /** The page draws its own background edge to edge (the dashboard), so the content area has no padding. */
  fullBleed?: boolean;
}

function isFullBleed(handle: unknown): boolean {
  return typeof handle === 'object' && handle !== null && (handle as AppRouteHandle).fullBleed === true;
}

function AppShell() {
  const visitor = useShareVisitor();
  const fullBleed = useMatches().some(match => isFullBleed(match.handle));
  return (
    <Layout className="app-layout h-dvh">
      {visitor ? <VisitorHeader /> : <HeaderBar />}
      <Layout.Content className={`flex min-h-0 flex-col overflow-auto${fullBleed ? '' : ' p-6'}`}>
        <Outlet />
      </Layout.Content>
      {!visitor && <DataSourceSetup />}
    </Layout>
  );
}

/**
 * Shell for every page except login, the OAuth consent and the embedded dashboard. A share link opened without a login
 * gets it too, with the visitor's header and no data source setup. It is exactly one screen high and the content area
 * scrolls, so a page can fill the height left under the header (`flex-1 min-h-0`), as the directory listing does.
 */
export function AppLayout() {
  return (
    <ShareVisitorProvider>
      <AppShell />
    </ShareVisitorProvider>
  );
}
