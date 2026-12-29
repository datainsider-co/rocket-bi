import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dashboardFromJson } from '@/core/dashboard/Dashboard';
import { DashboardService } from '@/core/dashboard/DashboardService';
import { DefaultDirectoryId, Directory, DirectoryParents } from '@/core/directory/Directory';
import { DirectoryService } from '@/core/directory/DirectoryService';
import { ShareService } from '@/core/share/ShareService';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { fakeShareService } from '@/features/share/testing';
import { hashPassword } from '@/shared/security/hashPassword';
import { fakeDashboardService, fakeDirectoryService } from '../testing';

const OWNER = { username: 'root', full_name: 'Root User' };
const SALES = new Directory({ id: 2, name: 'Sales', parent_id: 1, directory_type: 'directory', owner: OWNER });
const ARCHIVE = new Directory({ id: 5, name: 'Archive', parent_id: 1, directory_type: 'directory', owner: OWNER });
const KPI = new Directory({
  id: 3,
  name: 'KPI',
  parent_id: 1,
  directory_type: 'dashboard',
  dashboard_id: 9,
  is_starred: true,
  owner: OWNER
});

/** A dashboard with a tab holding one widget, and the copy the server makes of it: new ids, the tab still on the old one. */
const KPI_SOURCE = {
  id: 9,
  name: 'KPI',
  owner_id: 'root',
  widgets: [
    { class_name: 'text_widget', id: 3, content: 'a' },
    { class_name: 'tab_widget', id: 12, tab_items: [{ name: 'Tab', widget_ids: [3] }] }
  ],
  widget_positions: {}
};
const KPI_COPY = {
  id: 16,
  name: 'KPI copy',
  owner_id: 'root',
  widgets: [
    { class_name: 'tab_widget', id: 111, tab_items: [{ name: 'Tab', widget_ids: [3] }], extra_data: { origin: 12 } },
    { class_name: 'text_widget', id: 104, content: 'a', extra_data: { origin: 3 } }
  ],
  widget_positions: {}
};

function copyingDashboards() {
  return fakeDashboardService({
    getJson: vi.fn<DashboardService['getJson']>(async () => KPI_SOURCE),
    createFrom: vi.fn<DashboardService['createFrom']>(async () => dashboardFromJson(KPI_COPY))
  });
}

function renderAt(path: string, directories: DirectoryService, dashboards = fakeDashboardService(), share = fakeShareService()) {
  return renderAppAt(path, fakeAuthenticationService(), [
    di => {
      di.bindValue(DirectoryService, directories);
      di.bindValue(DashboardService, dashboards);
      di.bindValue(ShareService, share);
    }
  ]);
}

async function openSettings(name: string) {
  await userEvent.click(await screen.findByRole('button', { name: `Settings of ${name}` }));
}

function movingDirectories(overrides: Partial<Parameters<typeof fakeDirectoryService>[0]> = {}) {
  return fakeDirectoryService({
    // Archive (5) and the new folder (100) are empty.
    list: vi.fn<DirectoryService['list']>(async id => (id === 5 || id === 100 ? [] : [ARCHIVE, SALES])),
    ...overrides
  });
}

/** Opens `Move to` or `Copy` for a row and returns the dialog that picks the target folder. */
async function openPicker(directoryName: string, verb: 'Move' | 'Copy') {
  await openSettings(directoryName);
  await userEvent.click(await screen.findByText(verb === 'Move' ? 'Move to' : 'Copy'));
  return screen.findByRole('dialog', { name: `${verb} "${directoryName}" to` });
}

async function openNewFolderForm(dialog: HTMLElement) {
  await userEvent.click(within(dialog).getByRole('button', { name: 'New folder' }));
  return within(dialog).findByRole('textbox', { name: 'Folder name' });
}

describe('directory listing', () => {
  beforeEach(() => {
    saveSession('session-1', 60);
    // A wide screen: the Action column only shows from `md` up.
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

  it('redirects home to All Data and lists the root', async () => {
    const service = fakeDirectoryService({ list: vi.fn<DirectoryService['list']>(async () => [KPI, SALES]) });
    const router = renderAt('/', service);

    expect(await screen.findByText('Sales')).toBeInTheDocument();
    expect(screen.getByText('KPI')).toBeInTheDocument();
    expect(screen.getByLabelText('Starred')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/mydata');
    expect(service.list).toHaveBeenCalledWith(DefaultDirectoryId.MyData, [{ field: 'name', order: 'ASC' }]);
  });

  it('opens a folder, with its breadcrumb, and a dashboard', async () => {
    const service = fakeDirectoryService({
      list: vi.fn<DirectoryService['list']>(async id => (id === 2 ? [] : [KPI, SALES])),
      getParents: vi.fn<DirectoryService['getParents']>(
        async () =>
          new DirectoryParents({
            parent_directories: [
              { id: 1, name: 'root-root', parent_id: -1 },
              { id: 2, name: 'Sales', parent_id: 1 }
            ]
          })
      )
    });
    const router = renderAt('/mydata', service);

    await userEvent.click(await screen.findByText('Sales'));

    await waitFor(() => expect(router.state.location.pathname).toBe('/mydata/sales-2'));
    expect(await screen.findByText('Your dashboard listing is empty', { exact: false })).toBeInTheDocument();
    expect(service.getParents).toHaveBeenCalledWith(2);
    // The breadcrumb, since the folder itself is empty.
    expect(screen.getByText('Sales')).toBeInTheDocument();

    await userEvent.click(within(screen.getByRole('navigation', { name: 'Directory' })).getByText('All Data'));
    await userEvent.click(await screen.findByText('KPI'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/kpi-9'));
  });

  it('creates a folder in the open folder and opens it', async () => {
    const service = fakeDirectoryService();
    const router = renderAt('/mydata/sales-2', service);

    await userEvent.click(await screen.findByRole('button', { name: 'New' }));
    await userEvent.click(await screen.findByText('Folder'));
    await userEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText('Field is required.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Folder name'), 'Q1');
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/mydata/q1-100'));
    expect(service.createFolder).toHaveBeenCalledWith('Q1', 2);
  });

  it('shows the server error when creating a dashboard fails', async () => {
    const dashboards = fakeDashboardService({
      create: vi.fn<DashboardService['create']>(async () => {
        throw new Error('Dashboard already exists');
      })
    });
    renderAt('/starred', fakeDirectoryService(), dashboards);

    await userEvent.click(await screen.findByRole('button', { name: 'New' }));
    await userEvent.click(await screen.findByText('Dashboard'));
    await userEvent.type(await screen.findByLabelText('Dashboard name'), 'KPI');
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(await screen.findByText('Dashboard already exists')).toBeInTheDocument();
    expect(dashboards.create).toHaveBeenCalledWith('KPI', DefaultDirectoryId.MyData);
  });

  it('renames a dashboard through the dashboard API', async () => {
    const service = fakeDirectoryService({ list: vi.fn<DirectoryService['list']>(async () => [KPI]) });
    const dashboards = fakeDashboardService();
    renderAt('/mydata', service, dashboards);

    await openSettings('KPI');
    await userEvent.click(await screen.findByText('Rename'));
    const input = await screen.findByRole('textbox', { name: 'Name' });
    expect(input).toHaveValue('KPI');
    await userEvent.clear(input);
    await userEvent.type(input, 'KPI 2026');
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));

    await waitFor(() => expect(dashboards.rename).toHaveBeenCalledWith(9, 'KPI 2026'));
    expect(service.rename).not.toHaveBeenCalled();
  });

  it('moves a folder into another one', async () => {
    const service = fakeDirectoryService({ list: vi.fn<DirectoryService['list']>(async id => (id === 5 ? [] : [ARCHIVE, SALES])) });
    renderAt('/mydata', service);

    await openSettings('Sales');
    await userEvent.click(await screen.findByText('Move to'));
    const dialog = await screen.findByRole('dialog', { name: 'Move "Sales" to' });
    // The folder being moved is not a target.
    expect(within(dialog).queryByText('Sales')).not.toBeInTheDocument();
    await userEvent.click(await within(dialog).findByText('Archive'));
    expect(await within(dialog).findByText('No folders')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Select' }));

    await waitFor(() => expect(service.move).toHaveBeenCalledWith(2, 5));
  });

  it('creates a folder in the move dialog, goes into it and moves there', async () => {
    const service = movingDirectories();
    renderAt('/mydata', service);
    const dialog = await openPicker('Sales', 'Move');

    const input = await openNewFolderForm(dialog);
    expect(within(dialog).getByText('Create a new folder in My Data')).toBeInTheDocument();
    expect(within(dialog).queryByText('Archive')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Select' })).toBeDisabled();
    await userEvent.type(input, '2026');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(await within(dialog).findByText('No folders')).toBeInTheDocument();
    expect(within(dialog).getByText('2026')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox', { name: 'Folder name' })).not.toBeInTheDocument();
    expect(service.createFolder).toHaveBeenCalledWith('2026', DefaultDirectoryId.MyData);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Select' }));
    await waitFor(() => expect(service.move).toHaveBeenCalledWith(2, 100));
  });

  it('creates the folder inside the folder the move dialog is in', async () => {
    const service = movingDirectories();
    renderAt('/mydata', service);
    const dialog = await openPicker('Sales', 'Move');
    await userEvent.click(await within(dialog).findByText('Archive'));

    const input = await openNewFolderForm(dialog);
    expect(within(dialog).getByText('Create a new folder in Archive')).toBeInTheDocument();
    await userEvent.type(input, '2026{Enter}');

    await waitFor(() => expect(service.createFolder).toHaveBeenCalledWith('2026', 5));
    expect(await within(dialog).findByText('2026')).toBeInTheDocument();
  });

  it('creates a folder in the copy dialog and copies into it', async () => {
    const service = movingDirectories({ list: vi.fn<DirectoryService['list']>(async id => (id === 100 ? [] : [ARCHIVE, KPI])) });
    const dashboards = copyingDashboards();
    renderAt('/mydata', service, dashboards);
    const dialog = await openPicker('KPI', 'Copy');

    await userEvent.type(await openNewFolderForm(dialog), '2026');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findByText('No folders')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Select' }));

    await waitFor(() => expect(dashboards.createFrom).toHaveBeenCalledWith(expect.objectContaining({ parent_directory_id: 100 })));
  });

  it.each([
    ['', 'Field is required.'],
    ['a/b', `Field can't contain any of the following characters: /\\"?*><:|`]
  ])('rejects the folder name "%s" without calling the server', async (name, message) => {
    const service = movingDirectories();
    renderAt('/mydata', service);
    const dialog = await openPicker('Sales', 'Move');

    const input = await openNewFolderForm(dialog);
    if (name) await userEvent.type(input, name);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    expect(service.createFolder).not.toHaveBeenCalled();
  });

  it('keeps the form open with the server error, and forgets it once the form is closed', async () => {
    const service = movingDirectories({
      createFolder: vi.fn<DirectoryService['createFolder']>(async () => {
        throw new Error('Folder already exists');
      })
    });
    renderAt('/mydata', service);
    const dialog = await openPicker('Sales', 'Move');

    await userEvent.type(await openNewFolderForm(dialog), '2026');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(await within(dialog).findByText('Folder already exists')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: 'Folder name' })).toHaveValue('2026');
    expect(within(dialog).getByRole('button', { name: 'Select' })).toBeDisabled();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Back to folders' }));
    expect(await within(dialog).findByText('Archive')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Select' })).toBeEnabled();
    expect(await openNewFolderForm(dialog)).toHaveValue('');
    expect(within(dialog).queryByText('Folder already exists')).not.toBeInTheDocument();
  });

  it('sends one request when Create is pressed twice', async () => {
    const createFolder = vi.fn<DirectoryService['createFolder']>(() => new Promise<Directory>(() => {}));
    renderAt('/mydata', movingDirectories({ createFolder }));
    const dialog = await openPicker('Sales', 'Move');

    const input = await openNewFolderForm(dialog);
    await userEvent.type(input, '2026{Enter}{Enter}');

    await waitFor(() => expect(createFolder).toHaveBeenCalled());
    expect(createFolder).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByRole('button', { name: 'Back to folders' })).toBeDisabled();
  });

  it('duplicates a dashboard into the open folder and points its tabs at the copied widgets', async () => {
    const service = fakeDirectoryService({ list: vi.fn<DirectoryService['list']>(async () => [KPI, SALES]) });
    const dashboards = copyingDashboards();
    renderAt('/mydata', service, dashboards);

    await openSettings('Sales');
    // v1 can't copy a folder.
    expect(await screen.findByText('Rename')).toBeInTheDocument();
    expect(screen.queryByText('Duplicate')).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');

    await openSettings('KPI');
    await userEvent.click(await screen.findByText('Duplicate'));

    await waitFor(() => expect(dashboards.editWidget).toHaveBeenCalledTimes(1));
    expect(dashboards.getJson).toHaveBeenCalledWith(9);
    expect(dashboards.createFrom).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'KPI copy', parent_directory_id: DefaultDirectoryId.MyData, directory_type: 'dashboard' })
    );
    expect(dashboards.editWidget).toHaveBeenCalledWith(16, expect.objectContaining({ id: 111, tab_items: [{ name: 'Tab', widget_ids: [104] }] }));
    // The listing is read again, so the copy shows.
    await waitFor(() => expect(vi.mocked(service.list).mock.calls.length).toBeGreaterThan(1));
  });

  it('copies a dashboard into a picked folder and opens that folder', async () => {
    const service = fakeDirectoryService({
      list: vi.fn<DirectoryService['list']>(async id => (id === 5 ? [] : [ARCHIVE, KPI])),
      getParents: vi.fn<DirectoryService['getParents']>(
        async () => new DirectoryParents({ root_directory: { id: 1, parent_id: -1 }, is_all: true, parent_directories: [{ id: 1, parent_id: -1 }, { id: 5, name: 'Archive', parent_id: 1 }] })
      )
    });
    const dashboards = copyingDashboards();
    renderAt('/mydata', service, dashboards);

    await openSettings('KPI');
    await userEvent.click(await screen.findByText('Copy'));
    const dialog = await screen.findByRole('dialog', { name: 'Copy "KPI" to' });
    await userEvent.click(await within(dialog).findByText('Archive'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Select' }));

    await waitFor(() => expect(dashboards.createFrom).toHaveBeenCalledWith(expect.objectContaining({ name: 'KPI copy', parent_directory_id: 5 })));
    // It then shows the folder the copy went into (the picker never asks for a folder's parents).
    await waitFor(() => expect(service.getParents).toHaveBeenCalledWith(5));
  });

  it('asks for the password of a protected dashboard before copying it', async () => {
    const locked = new Directory({ ...KPI.toJson(), data: { config: { enabled: true, hashed_password: hashPassword('s3cret') } } });
    const service = fakeDirectoryService({ list: vi.fn<DirectoryService['list']>(async () => [locked]) });
    const dashboards = copyingDashboards();
    renderAt('/mydata', service, dashboards);

    await openSettings('KPI');
    await userEvent.click(await screen.findByText('Duplicate'));
    const dialog = await screen.findByRole('dialog', { name: 'Password Validation' });
    await userEvent.type(within(dialog).getByLabelText('Password'), 'wrong');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Access' }));
    expect(await within(dialog).findByText('Password is incorrect!')).toBeInTheDocument();
    expect(dashboards.getJson).not.toHaveBeenCalled();

    await userEvent.clear(within(dialog).getByLabelText('Password'));
    await userEvent.type(within(dialog).getByLabelText('Password'), 's3cret');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Access' }));
    await waitFor(() => expect(dashboards.createFrom).toHaveBeenCalled());
  });

  it('says so when the copy was made but its tabs could not be saved', async () => {
    const service = fakeDirectoryService({ list: vi.fn<DirectoryService['list']>(async () => [KPI]) });
    const dashboards = copyingDashboards();
    vi.mocked(dashboards.editWidget).mockRejectedValue(new Error('boom'));
    renderAt('/mydata', service, dashboards);

    await openSettings('KPI');
    await userEvent.click(await screen.findByText('Duplicate'));

    expect(await screen.findByText('"KPI copy" was created, but its tabs could not be updated. Please try again.')).toBeInTheDocument();
  });

  it('stars and removes from the settings menu', async () => {
    const service = fakeDirectoryService({ list: vi.fn<DirectoryService['list']>(async () => [SALES]) });
    renderAt('/mydata', service);

    await openSettings('Sales');
    await userEvent.click(await screen.findByText('Add to starred'));
    await waitFor(() => expect(service.star).toHaveBeenCalledWith(2));

    await openSettings('Sales');
    await userEvent.click(await screen.findByText('Remove'));
    expect(await screen.findByText("Are you sure to delete folder 'Sales'?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(service.remove).toHaveBeenCalledWith(2));
  });

  it('shares a folder from its row and reloads the listing after Apply', async () => {
    const service = fakeDirectoryService({ list: vi.fn<DirectoryService['list']>(async () => [SALES]) });
    const share = fakeShareService();
    renderAt('/mydata', service, fakeDashboardService(), share);

    await userEvent.click(await screen.findByRole('button', { name: 'Share Sales' }));
    expect(await screen.findByRole('list', { name: 'People with access' })).toBeInTheDocument();
    expect(share.getSharing).toHaveBeenCalledWith({ type: 'directory', id: 2 }, 0, 100);

    await userEvent.click(screen.getByRole('button', { name: 'Get link' }));
    expect(await screen.findByRole('textbox', { name: 'Link' })).toHaveValue(`${window.location.origin}/shared/sales-2?token=tok-1`);
    expect(screen.queryByRole('switch', { name: 'Password protection' })).not.toBeInTheDocument();
    const loads = vi.mocked(service.list).mock.calls.length;
    await userEvent.click(screen.getAllByRole('button', { name: 'Apply' })[0] as HTMLElement);

    await waitFor(() => expect(screen.queryByRole('list', { name: 'People with access' })).not.toBeInTheDocument());
    await waitFor(() => expect(vi.mocked(service.list).mock.calls.length).toBeGreaterThan(loads));
  });

  it('restores and deletes forever in Trash, where rows do not open', async () => {
    const service = fakeDirectoryService({ listTrash: vi.fn<DirectoryService['listTrash']>(async () => [SALES]) });
    const router = renderAt('/trash', service);

    await userEvent.click(await screen.findByText('Sales'));
    expect(router.state.location.pathname).toBe('/trash');

    await userEvent.click(screen.getByRole('button', { name: 'Restore Sales' }));
    await waitFor(() => expect(service.restore).toHaveBeenCalledWith(2));

    await userEvent.click(screen.getByRole('button', { name: 'Delete Sales' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(service.deleteForever).toHaveBeenCalledWith(2));
  });

  it('shows a load error with Retry', async () => {
    const list = vi.fn<DirectoryService['list']>(async () => {
      throw new Error('Load failed');
    });
    renderAt('/mydata', fakeDirectoryService({ list }));

    expect(await screen.findByText('Load failed')).toBeInTheDocument();
    list.mockResolvedValue([SALES]);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Sales')).toBeInTheDocument();
  });
});
