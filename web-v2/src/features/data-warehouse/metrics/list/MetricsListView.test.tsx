import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type { JsonObject } from '@/core/json/json';
import { aMetric, definitionJson } from '../testing';
import { MetricsListView, type MetricsListViewProps } from './MetricsListView';

type Admin = NonNullable<MetricsListViewProps['admin']>;
type Table = MetricsListViewProps['table'];

const REVENUE = aMetric({ id: 1 });
const ORDERS = aMetric({ id: 2, name: 'orders', display_name: 'Orders', pending_version_id: 12 });

const aTable = (overrides: Partial<Table> = {}): Table => ({
  body: 'table',
  error: '',
  emptyText: '',
  metrics: [REVENUE, ORDERS],
  total: 2,
  page: 1,
  pageSize: 20,
  isFetching: false,
  ...overrides
});

const oneMetric = (overrides: JsonObject): Table => aTable({ metrics: [aMetric(overrides)], total: 1 });

const asAdmin = (selectedIds: number[] = []): Admin => ({
  selection: { selectedIds, onChange: vi.fn<Admin['selection']['onChange']>() },
  onCertifySelected: vi.fn<Admin['onCertifySelected']>(),
  isCertifying: false,
  onScan: vi.fn<Admin['onScan']>(),
  isScanning: false,
  onCreate: vi.fn<Admin['onCreate']>()
});

function setup(overrides: Partial<MetricsListViewProps> = {}) {
  const props: MetricsListViewProps = {
    tabs: { active: 'certified', counts: { draft: 24, certified: 2, broken: undefined }, onChange: vi.fn<MetricsListViewProps['tabs']['onChange']>() },
    search: { text: '', onChange: vi.fn<MetricsListViewProps['search']['onChange']>() },
    table: aTable(),
    handlers: {
      onPageChange: vi.fn<MetricsListViewProps['handlers']['onPageChange']>(),
      onRetry: vi.fn<MetricsListViewProps['handlers']['onRetry']>(),
      onOpen: vi.fn<MetricsListViewProps['handlers']['onOpen']>()
    },
    components: { byId: new Map(), names: new Map(), isReady: true },
    admin: undefined,
    renderValue: metric => `value of ${metric.name}`,
    ...overrides
  };
  render(
    <MemoryRouter>
      <MetricsListView {...props} />
    </MemoryRouter>
  );
  return { props, user: userEvent.setup() };
}

const rowOf = (name: string) => screen.getByRole('link', { name }).closest('tr') as HTMLElement;

describe('MetricsListView', () => {
  it('shows what each metric is and is worth', () => {
    setup();

    const row = within(rowOf('Revenue'));
    expect(row.getByText('revenue')).toBeInTheDocument();
    expect(row.getByText('SUM(amount)')).toBeInTheDocument();
    expect(row.getByText('12 widgets with the same formula')).toBeInTheDocument();
    expect(row.getByText('value of revenue')).toBeInTheDocument();
  });

  it('tells admins, and only them, which metrics have changes waiting for approval', () => {
    setup({ admin: asAdmin() });
    expect(within(rowOf('Orders')).getByText('Pending changes')).toBeInTheDocument();
    expect(within(rowOf('Revenue')).queryByText('Pending changes')).not.toBeInTheDocument();
    cleanup();

    setup();
    expect(screen.queryByText('Pending changes')).not.toBeInTheDocument();
  });

  it('counts the metrics of each tab, when known', () => {
    setup();

    expect(screen.getByRole('tab', { name: 'Draft 24' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: 'Certified 2' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Broken' })).toBeInTheDocument();
  });

  it('selects no tab until one is chosen', async () => {
    const onChange = vi.fn<MetricsListViewProps['tabs']['onChange']>();
    const { user } = setup({ tabs: { active: undefined, counts: { draft: undefined, certified: 2, broken: 0 }, onChange } });

    expect(screen.queryByRole('tab', { selected: true })).not.toBeInTheDocument();

    // The first tab is the one antd would have selected by itself.
    await user.click(screen.getByRole('tab', { name: 'Draft' }));
    expect(onChange).toHaveBeenCalledWith('draft');
  });

  it('offers nothing to change to those who are not admins', () => {
    setup();

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rescan/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New metric' })).not.toBeInTheDocument();
  });

  it('lets an admin pick only what can be certified', async () => {
    const admin = asAdmin();
    const { user } = setup({ admin });

    expect(screen.getByRole('checkbox', { name: 'Select Orders' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Select Revenue' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Certify/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Select all' }));

    expect(admin.selection.onChange).toHaveBeenCalledWith([2]);
  });

  it('certifies the picked metrics', async () => {
    const admin = asAdmin([2]);
    const { user } = setup({ admin });

    await user.click(screen.getByRole('button', { name: /Certify 1 selected/ }));

    expect(admin.onCertifySelected).toHaveBeenCalledOnce();
  });

  it('shows why a metric is broken, without offering to certify it', () => {
    setup({
      table: oneMetric({ status: 'broken', broken_reason: 'column orders.cost no longer exists', pending_version_id: 12 }),
      admin: asAdmin()
    });

    expect(screen.getByText('column orders.cost no longer exists')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('says nothing about widgets for a metric no scan has counted', () => {
    setup({ table: oneMetric({ evidence: undefined }) });

    expect(within(rowOf('Revenue')).queryByText(/widget/)).not.toBeInTheDocument();
  });

  it('counts the filters of a definition', () => {
    setup({ table: oneMetric({ definition: definitionJson({ filters: [{ class_name: 'equal' }] }) }) });

    expect(screen.getByText('SUM(amount) · 1 filter')).toBeInTheDocument();
  });

  describe('of a ratio', () => {
    const table = oneMetric({ definition: { class_name: 'ratio', numerator_id: 1, denominator_id: 2 } });

    it('names its components', () => {
      const names = new Map([
        [1, 'Revenue'],
        [2, 'Orders']
      ]);
      setup({ table, components: { byId: new Map(), names, isReady: true } });

      expect(screen.getByText('Revenue ÷ Orders')).toBeInTheDocument();
    });

    it('waits for their names', () => {
      setup({ table, components: { byId: new Map(), names: new Map(), isReady: false } });

      expect(screen.getByLabelText('Loading definition')).toBeInTheDocument();
      expect(screen.queryByText(/÷/)).not.toBeInTheDocument();
    });
  });

  it('opens a metric from its row, but not from around its checkbox', async () => {
    const { props, user } = setup({ admin: asAdmin() });

    await user.click(screen.getByText('value of orders'));
    expect(props.handlers.onOpen).toHaveBeenCalledWith(2);

    await user.click(screen.getByRole('checkbox', { name: 'Select Orders' }).closest('td') as HTMLElement);
    expect(props.handlers.onOpen).toHaveBeenCalledOnce();
  });

  it('links to a metric, without the row opening it too', async () => {
    const { props, user } = setup();

    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute('href', '/data-warehouse/metrics/2');
    await user.click(screen.getByRole('link', { name: 'Orders' }));

    expect(props.handlers.onOpen).not.toHaveBeenCalled();
  });

  it('shows a spinner, not a table, while loading', () => {
    setup({ table: aTable({ body: 'loading', metrics: [], total: 0 }) });

    expect(screen.getByLabelText('Loading')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('says why there is nothing to show', () => {
    setup({ table: aTable({ body: 'empty', emptyText: 'No broken metrics', metrics: [], total: 0 }) });

    expect(screen.getByText('No broken metrics')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('offers to try again after an error', async () => {
    const { props, user } = setup({ table: aTable({ body: 'error', error: 'Failed to fetch', metrics: [], total: 0 }) });

    expect(screen.getByText('Failed to fetch')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try Again' }));

    expect(props.handlers.onRetry).toHaveBeenCalledOnce();
  });
});
