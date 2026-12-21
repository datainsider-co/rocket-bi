import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type { JsonObject } from '@/core/json/json';
import { pendingDefinitionOf, runningDefinitionOf } from '@/core/semantic/Metric';
import { aMetric, aMetricDetail, definitionJson } from '../testing';
import type { MetricDependents, MetricDetailActions, MetricDetailState, MetricNames } from './metricDetail.types';
import { MetricDetailView } from './MetricDetailView';

const value = (amount: number) => ({ label: 'Nov 2026', isLoading: false, value: amount });

const NO_DEPENDENTS: MetricDependents = { usages: [], ratios: [], error: null, isFetching: false, onReload: () => undefined };

const PENDING: JsonObject = { pending_version_id: 12, pending_definition: definitionJson({ aggregation: 'AVG' }) };

interface Options {
  isAdmin?: boolean;
  dependents?: Partial<MetricDependents>;
  metricNames?: MetricNames;
}

function setup(overrides: JsonObject = {}, { isAdmin = false, dependents = {}, metricNames = new Map() }: Options = {}) {
  const detail = aMetricDetail(overrides);
  const hasPending = isAdmin && detail.metric.pendingVersionId !== undefined;
  const state: MetricDetailState = {
    detail,
    metricNames,
    isAdmin,
    running: { definition: runningDefinitionOf(detail), value: value(1200) },
    pending: hasPending ? { definition: pendingDefinitionOf(detail), value: value(1310) } : undefined,
    dependents: { ...NO_DEPENDENTS, ...dependents }
  };
  const actions: MetricDetailActions = {
    isCertifying: false,
    isDiscarding: false,
    onCertify: vi.fn<() => void>(),
    onDiscardPending: vi.fn<() => void>(),
    onEdit: vi.fn<() => void>(),
    onDelete: vi.fn<() => void>()
  };
  render(
    <MemoryRouter>
      <MetricDetailView state={state} actions={actions} />
    </MemoryRouter>
  );
  return { actions, user: userEvent.setup() };
}

const button = (name: string) => screen.queryByRole('button', { name });

describe('MetricDetailView', () => {
  it('describes the metric to anyone, without what only admins may do', async () => {
    const { user } = setup(PENDING);

    expect(screen.getByRole('heading', { name: 'Revenue' })).toBeInTheDocument();
    expect(screen.getByText('Certified')).toBeInTheDocument();
    expect(screen.getByText('Money in')).toBeInTheDocument();
    expect(screen.getByText('Currency (USD)')).toBeInTheDocument();
    expect(screen.getByText('Scanned from widgets')).toBeInTheDocument();
    expect(screen.getByText('$1,200.00')).toBeInTheDocument();
    for (const name of ['Edit', 'Delete', 'Certify', 'Discard pending']) expect(button(name)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Pending changes' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Version history' }));
    expect(screen.getByText('Running')).toBeInTheDocument();
    expect(screen.queryByText('Pending')).not.toBeInTheDocument();
  });

  it('shows an admin the pending changes beside what runs', async () => {
    const { actions, user } = setup(PENDING, { isAdmin: true });

    const pending = within(screen.getByRole('region', { name: 'Pending changes' }));
    expect(pending.getByText('SUM(amount)')).toBeInTheDocument();
    expect(pending.getByText('$1,200.00')).toBeInTheDocument();
    expect(pending.getByText('AVG(amount)')).toBeInTheDocument();
    expect(pending.getByText('$1,310.00')).toBeInTheDocument();
    expect(pending.getByText(/^Proposed by root/)).toBeInTheDocument();

    await user.click(pending.getByRole('button', { name: 'Certify' }));
    expect(actions.onCertify).toHaveBeenCalledOnce();
    await user.click(pending.getByRole('button', { name: 'Discard pending' }));
    expect(actions.onDiscardPending).toHaveBeenCalledOnce();
  });

  it('tells pending changes apart that only differ in their filters', () => {
    const filter = (text: string) => ({
      class_name: 'equal',
      field: { class_name: 'table_field', db_name: 'sales', tbl_name: 'orders', field_name: 'status', field_type: 'string' },
      value: text
    });
    const definition = (text: string) => definitionJson({ filters: [filter(text)] });
    setup({ ...PENDING, definition: definition('paid'), pending_definition: definition('shipped') }, { isAdmin: true });

    const pending = within(screen.getByRole('region', { name: 'Pending changes' }));
    expect(pending.getAllByText('SUM(amount) · 1 filter')).toHaveLength(2);
    expect(pending.getByText(/status .* paid/)).toBeInTheDocument();
    expect(pending.getByText(/status .* shipped/)).toBeInTheDocument();
  });

  it('offers to certify a draft, which has no versions yet', async () => {
    const draft = { status: 'draft', published_version_id: undefined, certified_by: undefined, draft_definition: definitionJson() };
    const { actions, user } = setup(draft, { isAdmin: true });

    await user.click(screen.getByRole('button', { name: 'Certify' }));
    expect(actions.onCertify).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('tab', { name: 'Version history' }));
    expect(screen.getByText('No versions yet: this metric has never been certified')).toBeInTheDocument();
  });

  it('has nothing to certify when the metric is certified as it is', () => {
    setup({}, { isAdmin: true });

    expect(button('Edit')).toBeInTheDocument();
    expect(button('Delete')).toBeInTheDocument();
    expect(button('Certify')).not.toBeInTheDocument();
  });

  it('keeps linked widgets apart from widgets with the same formula', async () => {
    const { user } = setup();

    await user.click(screen.getByRole('tab', { name: 'Linked widgets (0)' }));

    expect(screen.getByText('No widget is linked to this metric yet')).toBeInTheDocument();
    expect(screen.getByText('12 widgets with the same formula')).toBeInTheDocument();
  });

  it('lists the linked widgets by dashboard and the ratios using the metric', async () => {
    const usages = [
      { dashboardId: 3, dashboardName: 'Sales', widgetId: 1, widgetName: 'By month' },
      { dashboardId: 3, dashboardName: 'Sales', widgetId: 2, widgetName: 'By city' }
    ];
    const { user } = setup({}, { dependents: { usages, ratios: [aMetric({ id: 20, display_name: 'Average order' })] } });

    await user.click(screen.getByRole('tab', { name: 'Linked widgets (2)' }));

    expect(screen.getByRole('link', { name: 'Sales' })).toHaveAttribute('href', '/dashboard/sales-3');
    expect(screen.getByText('By month')).toBeInTheDocument();
    expect(screen.getByText('By city')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Average order' })).toHaveAttribute('href', '/data-warehouse/metrics/20');
  });

  it('says why it could not load the linked widgets', async () => {
    const onReload = vi.fn<() => void>();
    const { user } = setup({}, { dependents: { usages: undefined, error: new Error('no access'), onReload } });

    await user.click(screen.getByRole('tab', { name: 'Linked widgets' }));
    expect(screen.getByText('no access')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(onReload).toHaveBeenCalledOnce();
  });

  it("links a ratio's parts, and names one that is gone by its id", () => {
    setup({ definition: { class_name: 'ratio', numerator_id: 8, denominator_id: 9 } }, { metricNames: new Map([[8, 'Cost']]) });

    expect(screen.getByRole('link', { name: 'Cost' })).toHaveAttribute('href', '/data-warehouse/metrics/8');
    expect(screen.getByText('#9')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '#9' })).not.toBeInTheDocument();
  });

  it('shows the targets in the format of the metric', async () => {
    const targets = [{ grain: 'month', value: 5000, valid_from: '2026-01-01' }];
    const { user } = setup({ targets });

    await user.click(screen.getByRole('tab', { name: 'Targets' }));

    expect(screen.getByRole('row', { name: 'Month $5,000.00 2026-01-01 --' })).toBeInTheDocument();
  });

  it('says what is wrong with a broken metric, and still describes it', () => {
    setup({ status: 'broken', broken_reason: 'table sales.orders does not exist' });

    expect(screen.getByRole('alert')).toHaveTextContent('table sales.orders does not exist');
    expect(screen.getByText('sales.orders')).toBeInTheDocument();
  });

  it('lists a version it cannot read', async () => {
    const { user } = setup({ definition: { class_name: 'sql' } });

    expect(screen.getByText("This metric's definition can't be read")).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Version history' }));
    expect(screen.getByRole('row', { name: /Running.*root/ })).toBeInTheDocument();
  });
});
