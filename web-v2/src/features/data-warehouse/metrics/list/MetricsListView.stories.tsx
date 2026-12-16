import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { fn } from 'storybook/test';
import type { JsonObject } from '@/core/json/json';
import { Metric } from '@/core/semantic/Metric';
import { MonthValueView } from '../value/MonthValueView';
import { MetricsListView, type MetricsListViewProps } from './MetricsListView';

/** As `GET /semantic/metrics` sends them. */
function metricOf(id: number, displayName: string, overrides: JsonObject = {}): Metric {
  return new Metric({
    id,
    name: displayName.toLowerCase().replaceAll(' ', '_'),
    display_name: displayName,
    status: 'draft',
    definition: {
      class_name: 'simple',
      db_name: 'sales',
      tbl_name: 'orders',
      measure: {
        class_name: 'binary',
        op: '-',
        left: { class_name: 'column', column: 'amount' },
        right: { class_name: 'column', column: 'discount' }
      },
      aggregation: 'SUM',
      filters: [{ class_name: 'not_equal' }],
      time_field: 'created_at'
    },
    evidence: { widget_count: 12 },
    ...overrides
  });
}

const CERTIFIED = { status: 'certified', published_version_id: 11 };
const DRAFTS = [metricOf(1, 'Revenue'), metricOf(2, 'Orders', { evidence: { widget_count: 1 } }), metricOf(3, 'Customers without a time field')];
const PUBLISHED = [
  metricOf(4, 'Net revenue', CERTIFIED),
  metricOf(5, 'Gross margin', {
    ...CERTIFIED,
    pending_version_id: 12,
    evidence: undefined,
    definition: { class_name: 'ratio', numerator_id: 4, denominator_id: 6 }
  })
];
const BROKEN = [metricOf(7, 'Profit', { status: 'broken', broken_reason: 'column sales.orders.cost no longer exists' })];

const VALUES: ReadonlyMap<number, number> = new Map([
  [1, 1_204_310.5],
  [2, 4310],
  [4, 980_400],
  [5, 0.42]
]);

const tableOf = (metrics: readonly Metric[], overrides: Partial<MetricsListViewProps['table']> = {}): MetricsListViewProps['table'] => ({
  body: 'table',
  error: '',
  emptyText: '',
  metrics,
  total: metrics.length,
  page: 1,
  pageSize: 20,
  isFetching: false,
  ...overrides
});

const adminOf = (selectedIds: number[] = []): MetricsListViewProps['admin'] => ({
  selection: { selectedIds, onChange: fn() },
  onCertifySelected: fn(),
  isCertifying: false,
  onScan: fn(),
  isScanning: false,
  onCreate: fn()
});

const tabsOf = (active: MetricsListViewProps['tabs']['active']): MetricsListViewProps['tabs'] => ({
  active,
  counts: { draft: 3, certified: 2, broken: 1 },
  onChange: fn()
});

const meta = {
  title: 'Data Warehouse/MetricsListView',
  component: MetricsListView,
  decorators: [
    Story => (
      <MemoryRouter>
        <div className="flex h-[560px] flex-col p-6">
          <Story />
        </div>
      </MemoryRouter>
    )
  ],
  args: {
    tabs: tabsOf('draft'),
    search: { text: '', onChange: fn() },
    table: tableOf(DRAFTS),
    handlers: { onPageChange: fn(), onRetry: fn(), onOpen: fn() },
    components: {
      byId: new Map(),
      names: new Map([
        [4, 'Net revenue'],
        [6, 'Gross revenue']
      ]),
      isReady: true
    },
    admin: adminOf([1, 2]),
    renderValue: ({ id, format }) => {
      const value = VALUES.get(id);
      const month = { label: 'Nov 2026', isLoading: false };
      return <MonthValueView month={value === undefined ? { ...month, reason: 'This metric has no time field' } : { ...month, value }} format={format} />;
    }
  }
} satisfies Meta<typeof MetricsListView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Drafts: Story = {};

/** Only the metric with pending changes can be picked. */
export const Certified: Story = { args: { tabs: tabsOf('certified'), table: tableOf(PUBLISHED), admin: adminOf() } };

export const Broken: Story = { args: { tabs: tabsOf('broken'), table: tableOf(BROKEN), admin: adminOf() } };

export const NotAnAdmin: Story = { args: { tabs: tabsOf('certified'), table: tableOf(PUBLISHED), admin: undefined } };

export const Empty: Story = { args: { table: tableOf([], { body: 'empty', emptyText: 'No metrics waiting for review' }), admin: adminOf() } };

/** No tab is selected until the drafts are counted. */
export const Loading: Story = { args: { tabs: tabsOf(undefined), table: tableOf([], { body: 'loading' }), admin: adminOf() } };

export const Failed: Story = { args: { table: tableOf([], { body: 'error', error: 'Failed to fetch' }), admin: adminOf() } };
