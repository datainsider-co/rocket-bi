import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams } from 'react-router';
import { useDi } from '@/app/di/DiContext';
import { DashboardService } from '@/core/dashboard/DashboardService';
import { FILTERS_PARAM, parseFiltersParam } from '@/core/query/filtersParam';
import { toLoginHref } from '@/features/auth/redirect.utils';
import { dashboardPath, embeddedDashboardPath, parseIdParam } from '@/shared/routing/idParam';
import { INVALID_SHARE_LINK_MESSAGE } from '@/shared/session/shareLink';
import { useShareVisitor } from '@/shared/session/ShareVisitorContext';
import { dashboardQueryOptions } from './dashboardQueries';
import { dashboardErrorMessage, isNotFoundError } from './dashboardDetail.utils';

const HOME = '/mydata';

/**
 * Loads the dashboard of `/dashboard/<slug>-<id>`. Like v1, an unknown dashboard goes back to All Data and a URL whose
 * name is out of date (renamed elsewhere) is rewritten, keeping the query string (`?token=`, filters). Embedded, an
 * unknown dashboard says so in place: the iframe has nowhere to go. So does a share link's visitor, whom any other page
 * would send to login.
 */
export function useDashboardPage(embedded = false) {
  const { name: param } = useParams();
  const id = parseIdParam(param);
  const service = useDi(DashboardService);
  const navigate = useNavigate();
  const location = useLocation();
  const isVisitor = useShareVisitor() !== undefined;
  const query = useQuery({ ...dashboardQueryOptions(service, id ?? 0), enabled: id !== undefined });
  const dashboard = query.data;
  // Read once per URL; the controls only take them as their starting point.
  const headerFilters = useMemo(() => parseFiltersParam(new URLSearchParams(location.search).get(FILTERS_PARAM)), [location.search]);

  const leavesWhenMissing = !embedded && !isVisitor;
  const isMissing = leavesWhenMissing && (id === undefined || isNotFoundError(query.error));
  useEffect(() => {
    if (isMissing) void navigate(HOME, { replace: true });
  }, [isMissing, navigate]);

  useEffect(() => {
    if (!dashboard) return;
    const path = (embedded ? embeddedDashboardPath : dashboardPath)(dashboard.id, dashboard.name);
    if (path !== location.pathname) void navigate({ pathname: path, search: location.search }, { replace: true });
  }, [dashboard, embedded, location.pathname, location.search, navigate]);

  // React Router counts entries it pushed; at 0 this page was opened directly.
  const canGoBack = typeof window.history.state?.idx === 'number' && window.history.state.idx > 0;
  const hasNowhereToGo = isVisitor && !canGoBack;

  // `/dashboard/<no id>`, when the page stays on it.
  const badUrlMessage = isVisitor ? INVALID_SHARE_LINK_MESSAGE : 'Dashboard not found';
  const errorMessage = query.error ? dashboardErrorMessage(query.error, isVisitor) : id === undefined ? badUrlMessage : undefined;

  return {
    dashboard,
    headerFilters,
    isLoading: query.isPending && !isMissing && id !== undefined,
    error: isMissing ? undefined : errorMessage,
    retry: () => void query.refetch(),
    /** Absent for a visitor who opened the link directly: there is no page to go to without a login. */
    goBack: hasNowhereToGo ? undefined : () => void (canGoBack ? navigate(-1) : navigate(HOME)),
    /** For that visitor, unless embedded: the login page doesn't belong in an iframe. */
    signInHref: hasNowhereToGo && !embedded ? toLoginHref(`${location.pathname}${location.search}`) : undefined
  };
}
