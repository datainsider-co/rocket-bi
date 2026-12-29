import type { ComponentType } from 'react';
import { Outlet, createBrowserRouter, redirect } from 'react-router';
import type { RouteObject } from 'react-router';
import { NotFoundPage } from '@/app/error/NotFoundPage';
import { featureFlags } from '@/app/featureFlags';
import { RouteErrorPage } from '@/app/error/RouteErrorPage';
import { AppLayout, type AppRouteHandle } from '@/app/layout/AppLayout';
import { PageLoading } from '@/app/layout/PageLoading';
import { CONNECTED_APPS_PATH, ORGANIZATION_SETTINGS_PATH } from '@/app/layout/header/header.utils';
import { redirectIfLoggedIn, requireSession, requireSessionOrShareToken } from '@/app/routeGuards';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { DataCookSection, getDataCookSection } from '@/features/data-cook/dataCook.utils';
import { DATABASES_PATH, WAREHOUSE_PATH } from '@/features/data-warehouse/warehouse.utils';

/**
 * Loads a page's chunk on first visit. Layouts, guards and error pages stay in the main bundle so they can render
 * even when a page chunk fails to load.
 */
function lazyPage<M>(load: () => Promise<M>, pick: (module: M) => ComponentType): Pick<RouteObject, 'lazy'> {
  return { lazy: async () => ({ Component: pick(await load()) }) };
}

/** Data Ingestion at v1's paths, behind its feature flag (`VITE_ENABLE_INGESTION`); off, the paths are Not found. */
const ingestionRoutes: RouteObject[] = featureFlags.ingestion
  ? [
      {
        path: '/data-ingestion',
        ...lazyPage(() => import('@/features/ingestion/layout/IngestionLayout'), m => m.IngestionLayout),
        children: [
          { index: true, loader: () => redirect('/data-ingestion/data-source') },
          {
            path: 'data-source',
            ...lazyPage(() => import('@/features/ingestion/sources/DataSourcesPage'), m => m.DataSourcesPage)
          },
          ...['job', 'queued-job'].map(path => ({
            path,
            ...lazyPage(() => import('@/features/ingestion/jobs/JobsPage'), m => m.JobsPage)
          })),
          {
            path: 'job-history',
            ...lazyPage(() => import('@/features/ingestion/history/JobHistoryPage'), m => m.JobHistoryPage)
          }
        ]
      }
    ]
  : [];

/** Data Cook at v1's paths, under Data Warehouse. The ETL editor shares the layout, as in v1. */
const dataCookRoute: RouteObject = {
  path: 'data-cook',
  ...lazyPage(() => import('@/features/data-cook/layout/DataCookLayout'), m => m.DataCookLayout),
  children: [
    { index: true, loader: () => redirect(getDataCookSection(DataCookSection.MyEtl).path) },
    ...['my-etl', 'shared', 'trash'].map(path => ({
      path,
      ...lazyPage(() => import('@/features/data-cook/listing/EtlListingPage'), m => m.EtlListingPage)
    })),
    {
      path: 'history',
      ...lazyPage(() => import('@/features/data-cook/history/EtlHistoryPage'), m => m.EtlHistoryPage)
    },
    // `my-etl/create` too: one route, so the editor stays mounted when a new ETL gets its id and URL.
    {
      path: 'my-etl/:name',
      ...lazyPage(() => import('@/features/data-cook/editor/EtlEditorPage'), m => m.EtlEditorPage)
    }
  ]
};

/** Metrics, new in v2. `metrics/new` wins over `metrics/:id`: the router ranks a fixed segment above a param. */
const metricRoutes: RouteObject[] = [
  {
    path: 'metrics',
    ...lazyPage(() => import('@/features/data-warehouse/metrics/list/MetricsPage'), m => m.MetricsPage)
  },
  {
    path: 'metrics/:id',
    ...lazyPage(() => import('@/features/data-warehouse/metrics/detail/MetricDetailPage'), m => m.MetricDetailPage)
  },
  ...['metrics/new', 'metrics/:id/edit'].map(path => ({
    path,
    ...lazyPage(() => import('@/features/data-warehouse/metrics/form/MetricFormPage'), m => m.MetricFormPage)
  }))
];

/**
 * Data Warehouse at v1's paths, old `/data-management/*` links included. The server has no trash (`DATA_WAREHOUSE.md`,
 * DW0), so v1's Trash page goes to the listing.
 */
const warehouseRoutes: RouteObject[] = [
  { path: '/data-management/*', loader: () => redirect(WAREHOUSE_PATH) },
  {
    path: WAREHOUSE_PATH,
    children: [
      { index: true, loader: () => redirect(DATABASES_PATH) },
      ...['databases', 'databases/trash'].map(path => ({ path, loader: () => redirect(DATABASES_PATH) })),
      {
        path: 'databases/all',
        ...lazyPage(() => import('@/features/data-warehouse/databases/DatabasesPage'), m => m.DatabasesPage)
      },
      {
        path: 'schema',
        ...lazyPage(() => import('@/features/data-warehouse/schema/SchemaPage'), m => m.SchemaPage)
      },
      {
        path: 'query-editor',
        ...lazyPage(() => import('@/features/data-warehouse/query-editor/QueryEditorPage'), m => m.QueryEditorPage)
      },
      {
        path: 'relationship',
        ...lazyPage(() => import('@/features/data-warehouse/relationship/RelationshipPage'), m => m.RelationshipPage)
      },
      ...metricRoutes,
      dataCookRoute
    ]
  }
];

/**
 * Organization Settings at v1's paths. Only User Managements and DataSource Config are migrated; v1's other pages
 * (Overview, SSO, API keys, ...) are Not found.
 */
const organizationRoute: RouteObject = {
  path: ORGANIZATION_SETTINGS_PATH,
  ...lazyPage(() => import('@/features/organization/layout/OrganizationSettingsLayout'), m => m.OrganizationSettingsLayout),
  children: [
    {
      index: true,
      ...lazyPage(() => import('@/features/organization/layout/OrganizationIndexPage'), m => m.OrganizationIndexPage)
    },
    {
      path: 'user-management',
      ...lazyPage(() => import('@/features/organization/users/list/UsersPage'), m => m.UsersPage)
    },
    {
      path: 'user-management/:username',
      ...lazyPage(() => import('@/features/organization/users/detail/UserDetailPage'), m => m.UserDetailPage)
    },
    {
      path: 'clickhouse-config',
      ...lazyPage(() => import('@/features/organization/layout/DataSourceConfigRoute'), m => m.DataSourceConfigRoute)
    },
    { path: '*', element: <NotFoundPage /> }
  ]
};

/** Directory listings in the directory shell. */
function directoryRoute(paths: readonly string[]): RouteObject {
  return {
    ...lazyPage(() => import('@/features/directory/layout/DirectoryLayout'), m => m.DirectoryLayout),
    children: paths.map(path => ({
      path,
      ...lazyPage(() => import('@/features/directory/listing/DirectoryListingPage'), m => m.DirectoryListingPage)
    }))
  };
}

/** Every route of the app. Add a feature's page here; keep the page component in its feature folder. */
export const appRoutes: RouteObject[] = [
  {
    // Last resort: errors from loaders, layouts and failed chunk loads end up here.
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <PageLoading />,
    children: [
      {
        loader: args => redirectIfLoggedIn(args),
        element: (
          <AuthLayout>
            <Outlet />
          </AuthLayout>
        ),
        children: [
          {
            path: '/login',
            ...lazyPage(() => import('@/features/auth/login/LoginPage'), m => m.LoginPage)
          },
          {
            path: '/forgot-password',
            ...lazyPage(() => import('@/features/auth/forgot-password/ForgotPasswordPage'), m => m.ForgotPasswordPage)
          }
        ]
      },
      {
        // For an iframe. On the same domain the session cookie is shared; elsewhere the URL carries a share token.
        path: '/embedded/dashboard/:name',
        loader: args => requireSessionOrShareToken(args),
        errorElement: <RouteErrorPage />,
        ...lazyPage(() => import('@/features/dashboard/detail/DashboardPage'), m => m.EmbeddedDashboardPage)
      },
      {
        // The AI client opens this in the browser; the full query must survive the login round trip.
        path: '/oauth/authorize',
        loader: args => requireSession(args),
        element: (
          <AuthLayout>
            <Outlet />
          </AuthLayout>
        ),
        errorElement: <RouteErrorPage />,
        children: [
          {
            index: true,
            ...lazyPage(() => import('@/features/oauth/authorize/OAuthConsentPage'), m => m.OAuthConsentPage)
          }
        ]
      },
      {
        // No guard here: each group below has its own.
        element: <AppLayout />,
        children: [
          {
            // A page that crashes renders its error inside the app shell, so the header stays usable.
            errorElement: <RouteErrorPage />,
            children: [
              {
                // Only the pages a share link opens (`isShareLinkPath`).
                loader: args => requireSessionOrShareToken(args),
                children: [
                  {
                    // Above the directory shell: a visitor gets a read-only page in its place.
                    ...lazyPage(() => import('@/features/directory/shared-link/SharedFolderRoute'), m => m.SharedFolderRoute),
                    children: [directoryRoute(['/shared/:name'])]
                  },
                  {
                    path: '/dashboard/:name',
                    handle: { fullBleed: true } satisfies AppRouteHandle,
                    // The dashboard with ChartBuilder for edit mode (the embedded page has no edit mode).
                    ...lazyPage(() => import('@/features/chart-builder/DashboardBuilderPage'), m => m.DashboardBuilderPage)
                  }
                ]
              },
              {
                // Every other page needs a session. New pages go here.
                loader: args => requireSession(args),
                children: [
                  { index: true, loader: () => redirect('/mydata') },
                  directoryRoute(['/mydata/:name?', '/shared', '/recent/:name?', '/starred/:name?', '/trash']),
                  ...warehouseRoutes,
                  ...ingestionRoutes,
                  organizationRoute,
                  {
                    path: CONNECTED_APPS_PATH,
                    ...lazyPage(() => import('@/features/oauth/connected-apps/ConnectedAppsPage'), m => m.ConnectedAppsPage)
                  },
                  { path: '*', element: <NotFoundPage /> }
                ]
              }
            ]
          }
        ]
      }
    ]
  }
];

export function createAppRouter() {
  return createBrowserRouter(appRoutes);
}
