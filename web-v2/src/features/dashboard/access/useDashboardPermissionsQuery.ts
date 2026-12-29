import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { useDi } from '@/app/di/DiContext';
import type { Dashboard } from '@/core/dashboard/Dashboard';
import { DashboardService } from '@/core/dashboard/DashboardService';
import { DirectoryService } from '@/core/directory/DirectoryService';
import { ALL_RESOURCE_ACTIONS, ResourcePermissionService } from '@/core/permission/ResourcePermissionService';
import type { ResourceAction } from '@/core/permission/ResourcePermissionService';
import { getShareToken } from '@/core/session/session';
import { useCurrentUser } from '@/features/auth/current-user/useCurrentUser';
import { useShareVisitor } from '@/shared/session/ShareVisitorContext';
import { dashboardKeys } from '../detail/dashboardQueries';
import { dashboardDirectoryQueryOptions } from './dashboardDirectoryQuery';
import { OWNER_PERMISSIONS, permissionsOf, VIEW_ONLY, visitorPermissions, type DashboardPermissions } from './access.utils';

/** The user's own actions and, on a share link, the token's (v1 `PermissionHandler`). A dead token takes nothing away. */
async function actionsOfUser(service: ResourcePermissionService, id: number, tokenId: string | undefined): Promise<ResourceAction[]> {
  const [own, ofToken] = await Promise.all([
    service.permittedActions('dashboard', id, ALL_RESOURCE_ACTIONS),
    tokenId === undefined ? [] : service.permittedActionsOfToken(tokenId, 'dashboard', id, ALL_RESOURCE_ACTIONS).catch(() => [])
  ]);
  return [...own, ...ofToken];
}

/**
 * The viewer's permissions on the dashboard (v1 `DashboardDetail.loadPermissions`): all of them for the owner, else
 * what `share/dashboard/{id}/action_permitted` and the URL's share token grant; view only until they answer. A visitor
 * has the token's only, and never more than viewing and downloading. For a user on a share link, reading the dashboard's
 * directory is what gives them the rights of the link, so their own actions are asked for after it, even if it fails.
 */
export function useDashboardPermissionsQuery(dashboard: Dashboard | undefined): DashboardPermissions {
  const service = useDi(ResourcePermissionService);
  const user = useCurrentUser().data;
  const visitor = useShareVisitor();
  const isVisitor = visitor !== undefined;
  const tokenId = getShareToken(useLocation().search);
  const username = isVisitor ? undefined : user?.userInfo.username;
  const id = dashboard?.id ?? 0;
  const isOwner = dashboard !== undefined && username === dashboard.ownerId;
  const needsInvite = dashboard !== undefined && !isVisitor && tokenId !== undefined;
  const directory = useQuery({
    ...dashboardDirectoryQueryOptions(useDi(DashboardService), useDi(DirectoryService), id),
    enabled: needsInvite
  });
  const isInviteSettled = !needsInvite || (!directory.isPending && !directory.isFetching);
  const query = useQuery({
    queryKey: [...dashboardKeys.detail(id), 'permissions', tokenId],
    queryFn: () =>
      visitor
        ? service.permittedActionsOfToken(visitor.tokenId, 'dashboard', id, ALL_RESOURCE_ACTIONS)
        : actionsOfUser(service, id, tokenId),
    enabled: dashboard !== undefined && (isVisitor || username !== undefined) && !isOwner && isInviteSettled
  });
  const granted = useMemo(() => {
    if (!query.data) return VIEW_ONLY;
    return isVisitor ? visitorPermissions(query.data) : permissionsOf(query.data);
  }, [query.data, isVisitor]);
  return isOwner ? OWNER_PERMISSIONS : granted;
}
