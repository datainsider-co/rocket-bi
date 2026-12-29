import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Directory } from '@/core/directory/Directory';
import { DirectoryService } from '@/core/directory/DirectoryService';
import { ResourcePermissionService } from '@/core/permission/ResourcePermissionService';
import { DashboardService } from '@/core/dashboard/DashboardService';
import { dashboardFromJson } from '@/core/dashboard/Dashboard';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { fakeResourcePermissionService } from '@/features/dashboard/testing';
import { ApiError } from '@/shared/http/ApiError';
import { INVALID_SHARE_LINK_MESSAGE } from '@/shared/session/shareLink';
import { fakeDashboardService, fakeDirectoryService } from '../testing';

const OWNER = { username: 'root', full_name: 'Root User' };
const SALES = new Directory({ id: 8, name: 'Sales', parent_id: 1, directory_type: 'directory', owner: OWNER });
const EUROPE = new Directory({ id: 9, name: 'Europe', parent_id: 8, directory_type: 'directory', owner: OWNER });
const KPI = new Directory({ id: 3, name: 'KPI', parent_id: 8, directory_type: 'dashboard', dashboard_id: 5, owner: OWNER });
const QUERY = new Directory({ id: 4, name: 'Top customers', parent_id: 8, directory_type: 'queries', dashboard_id: 6, owner: OWNER });

const NAME_ASC = [{ field: 'name', order: 'ASC' }];
/** The dashboard's chunk is the largest one. */
const SLOW = { timeout: 5000 };

interface Overrides {
  get?: DirectoryService['get'];
  list?: DirectoryService['list'];
}

function renderShared(path: string, overrides: Overrides = {}) {
  const { get = async id => (id === 9 ? EUROPE : SALES), list = async id => (id === 8 ? [EUROPE, KPI, QUERY] : []) } = overrides;
  const auth = fakeAuthenticationService();
  const directories = fakeDirectoryService({
    get: vi.fn<DirectoryService['get']>(get),
    list: vi.fn<DirectoryService['list']>(list)
  });
  const permissions = fakeResourcePermissionService();
  const router = renderAppAt(path, auth, [
    di => {
      di.bindValue(DirectoryService, directories);
      di.bindValue(ResourcePermissionService, permissions);
      di.bindValue(
        DashboardService,
        fakeDashboardService({
          get: vi.fn<DashboardService['get']>(async id => dashboardFromJson({ id, name: 'KPI', owner_id: 'root', widgets: [], widget_positions: {} }))
        })
      );
    }
  ]);
  const url = () => router.state.location.pathname + router.state.location.search;
  return { auth, directories, permissions, router, url };
}

/** The methods of a fake service that were called. */
function calledMethods(service: DirectoryService): string[] {
  return Object.entries(service)
    .filter(([, method]) => vi.mocked(method).mock.calls.length > 0)
    .map(([name]) => name)
    .toSorted();
}

describe('shared folder link', () => {
  beforeEach(() => {
    clearSession();
    // A wide screen, where every column shows.
    vi.spyOn(window, 'matchMedia').mockImplementation(
      query =>
        ({
          matches: true,
          media: query,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {}
        }) as unknown as MediaQueryList
    );
  });
  afterEach(() => {
    clearSession();
    vi.restoreAllMocks();
  });

  describe('opened by a visitor', () => {
    it('lists the folder, asking for nothing but the folder and its items', async () => {
      const { auth, directories } = renderShared('/shared/sales-8?token=abc');

      expect(await screen.findByText('Europe')).toBeInTheDocument();
      expect(await screen.findByRole('heading', { name: 'Sales' })).toBeInTheDocument();
      expect(screen.getAllByText('Root User')).toHaveLength(3);
      expect(directories.get).toHaveBeenCalledWith(8);
      expect(directories.list).toHaveBeenCalledWith(8, NAME_ASC);
      expect(calledMethods(directories)).toEqual(['get', 'list']);
      expect(auth.checkSession).not.toHaveBeenCalled();
    });

    it('has nothing to change the folder with', async () => {
      renderShared('/shared/sales-8?token=abc');
      await screen.findByText('KPI');

      expect(screen.getByRole('columnheader', { name: 'Last Modified' })).toBeInTheDocument();
      expect(screen.queryByRole('columnheader', { name: 'Action' })).not.toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Directory' })).not.toBeInTheDocument();
      for (const name of [/New/, /Share/, /Settings/]) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    });

    it('opens a folder inside with the same token', async () => {
      const { directories, url } = renderShared('/shared/sales-8?token=abc');

      await userEvent.click(await screen.findByText('Europe'));

      await waitFor(() => expect(url()).toBe('/shared/europe-9?token=abc'));
      expect(await screen.findByRole('heading', { name: 'Europe' })).toBeInTheDocument();
      expect(directories.list).toHaveBeenLastCalledWith(9, NAME_ASC);
      expect(calledMethods(directories)).toEqual(['get', 'list']);
    });

    it('opens a dashboard inside with the same token, whatever its characters', { timeout: 15_000 }, async () => {
      const { permissions, router } = renderShared('/shared/sales-8?token=a%2Bb%2Fc%3D');

      await userEvent.click(await screen.findByText('KPI'));

      await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/kpi-5'), SLOW);
      expect(router.state.location.search).toBe('?token=a%2Bb%2Fc%3D');
      await waitFor(
        () => expect(permissions.permittedActionsOfToken).toHaveBeenCalledWith('a+b/c=', 'dashboard', 5, expect.anything()),
        SLOW
      );
    });

    it('does not open a saved query', async () => {
      const { url } = renderShared('/shared/sales-8?token=abc');

      await userEvent.click(await screen.findByText('Top customers'));

      expect(url()).toBe('/shared/sales-8?token=abc');
      expect(screen.getByText('Top customers').closest('tr')).not.toHaveClass('cursor-pointer');
      expect(screen.getByText('KPI').closest('tr')).toHaveClass('cursor-pointer');
    });

    it('sorts by name', async () => {
      const { directories } = renderShared('/shared/sales-8?token=abc');
      await screen.findByText('KPI');

      await userEvent.click(screen.getByRole('columnheader', { name: /Name/ }));

      await waitFor(() => expect(directories.list).toHaveBeenLastCalledWith(8, [{ field: 'name', order: 'DESC' }]));
    });

    it('says when the folder is empty, without offering to create anything', async () => {
      renderShared('/shared/sales-8?token=abc', { list: async () => [] });

      expect(await screen.findByText('This folder is empty')).toBeInTheDocument();
      expect(screen.queryByText('Click New', { exact: false })).not.toBeInTheDocument();
    });

    const REFUSALS: [string, ApiError][] = [
      ['not_allowed', new ApiError('You do not have permissions to perform this action!', 401, 'not_allowed')],
      ['not_authenticated', new ApiError('login required', 401, 'not_authenticated')],
      ['not_found', new ApiError('directory not found', 404, 'not_found')]
    ];

    it.each(REFUSALS)('says in place that the link does not work, for %s', async (_, error) => {
      const refuse = async () => Promise.reject(error);
      const { url } = renderShared('/shared/sales-8?token=abc', { get: refuse, list: refuse });

      expect(await screen.findByText(INVALID_SHARE_LINK_MESSAGE)).toBeInTheDocument();
      expect(screen.queryByText(error.message)).not.toBeInTheDocument();
      expect(url()).toBe('/shared/sales-8?token=abc');
    });

    it('says so too when only the folder itself is refused', async () => {
      const gone = new ApiError('directory not found', 404, 'not_found');
      renderShared('/shared/sales-8?token=abc', { get: async () => Promise.reject(gone), list: async () => [] });

      expect(await screen.findByText(INVALID_SHARE_LINK_MESSAGE)).toBeInTheDocument();
      expect(screen.queryByText('This folder is empty')).not.toBeInTheDocument();
    });

    it('shows the items when only the name of the folder could not be loaded', async () => {
      const failed = new ApiError('internal error', 500, 'internal_error');
      const { directories } = renderShared('/shared/sales-8?token=abc', { get: async () => Promise.reject(failed) });

      expect(await screen.findByText('KPI')).toBeInTheDocument();
      await waitFor(() => expect(directories.get).toHaveBeenCalled());
      expect(screen.queryByText('internal error')).not.toBeInTheDocument();
    });

    it('says the link does not work when the folder is refused, whatever else failed', async () => {
      renderShared('/shared/sales-8?token=abc', {
        get: async () => Promise.reject(new ApiError('directory not found', 404, 'not_found')),
        list: async () => Promise.reject(new ApiError('internal error', 500, 'internal_error'))
      });

      expect(await screen.findByText(INVALID_SHARE_LINK_MESSAGE)).toBeInTheDocument();
      expect(screen.queryByText('internal error')).not.toBeInTheDocument();
    });

    it('loads the folder and its items again on Refresh, showing that it does', async () => {
      const { directories } = renderShared('/shared/sales-8?token=abc');
      await screen.findByText('KPI');
      let answer: (items: Directory[]) => void = () => {};
      vi.mocked(directories.list).mockImplementationOnce(async () => new Promise<Directory[]>(resolve => (answer = resolve)));
      const refresh = screen.getByRole('button', { name: 'Refresh' });
      expect(refresh).not.toHaveClass('ant-btn-loading');

      await userEvent.click(refresh);

      await waitFor(() => expect(refresh).toHaveClass('ant-btn-loading'));
      expect(directories.get).toHaveBeenCalledTimes(2);
      expect(directories.list).toHaveBeenCalledTimes(2);
      answer([EUROPE, KPI, QUERY, new Directory({ id: 5, name: 'Asia', parent_id: 8, directory_type: 'directory', owner: OWNER })]);
      expect(await screen.findByText('Asia')).toBeInTheDocument();
      await waitFor(() => expect(refresh).not.toHaveClass('ant-btn-loading'));
    });

    it('says so, asking the server nothing, when the URL has no id', async () => {
      const { directories, url } = renderShared('/shared/sales?token=abc');

      expect(await screen.findByText(INVALID_SHARE_LINK_MESSAGE)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Retry|Refresh/ })).not.toBeInTheDocument();
      expect(calledMethods(directories)).toEqual([]);
      expect(url()).toBe('/shared/sales?token=abc');
    });

    it('shows any other error as it is, and tries again', async () => {
      const { directories } = renderShared('/shared/sales-8?token=abc');
      vi.mocked(directories.list).mockRejectedValueOnce(new ApiError('Cannot connect to the server', 0, 'network_error'));

      expect(await screen.findByText('Cannot connect to the server')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

      expect(await screen.findByText('KPI')).toBeInTheDocument();
      expect(screen.queryByText('Cannot connect to the server')).not.toBeInTheDocument();
    });
  });

  it('is the full listing for a logged-in user', async () => {
    saveSession('session-1', 60);
    const { directories } = renderShared('/shared/sales-8?token=abc');

    expect(await screen.findByRole('navigation', { name: 'Directory' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'New' })).toBeInTheDocument();
    await waitFor(() => expect(directories.listSharedWithMe).toHaveBeenCalledWith(8, NAME_ASC));
    expect(directories.getParents).toHaveBeenCalledWith(8);
    expect(directories.list).not.toHaveBeenCalled();
  });
});
