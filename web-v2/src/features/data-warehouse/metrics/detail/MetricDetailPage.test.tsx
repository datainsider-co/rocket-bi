import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JsonObject } from '@/core/json/json';
import { SchemaService } from '@/core/schema/SchemaService';
import { SemanticService } from '@/core/semantic/SemanticService';
import type { MetricUsage } from '@/core/semantic/SemanticResults';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { fakeSchemaService } from '@/features/dashboard/testing';
import { ApiError } from '@/shared/http/ApiError';
import { aMetric, aMetricDetail, anAdmin, definitionJson, fakeSemanticService } from '../testing';

const PATH = '/data-warehouse/metrics/7';
const PENDING: JsonObject = { pending_version_id: 12, pending_definition: definitionJson({ aggregation: 'AVG' }) };
const WIDGET: MetricUsage = { dashboardId: 3, dashboardName: 'Sales', widgetId: 5, widgetName: 'Revenue by month' };

const CITY_FILTER: JsonObject = {
  class_name: 'equal',
  field: { class_name: 'table_field', db_name: 'sales', tbl_name: 'orders', field_name: 'city', field_type: 'string' },
  value: 'Hue'
};

const refused = (message: string) => new ApiError(message, 400, 'bad_request');
const result = (value: unknown) => ({ headers: ['revenue'], records: [[value]] });
const getting = (overrides: JsonObject) => vi.fn<SemanticService['get']>(async id => aMetricDetail({ id, ...overrides }));

interface Options {
  isAdmin?: boolean;
  schema?: SchemaService;
}

function setup(overrides: Partial<SemanticService> = {}, { isAdmin = true, schema = fakeSchemaService() }: Options = {}) {
  const service = fakeSemanticService(overrides);
  const router = renderAppAt(PATH, isAdmin ? fakeAuthenticationService({}, anAdmin()) : fakeAuthenticationService(), [
    di => {
      di.bindValue(SemanticService, service);
      di.bindValue(SchemaService, schema);
    }
  ]);
  return { router, service, schema, user: userEvent.setup() };
}

const openDelete = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Delete' }));
  return within(await screen.findByRole('dialog'));
};

beforeEach(() => saveSession('ssid-1', 60));
afterEach(() => clearSession());

describe('MetricDetailPage', () => {
  it('shows what the metric is worth now and once the pending changes are certified', async () => {
    const { service } = setup({
      get: getting(PENDING),
      query: vi.fn<SemanticService['query']>(async () => result(1200)),
      preview: vi.fn<SemanticService['preview']>(async () => result('1310'))
    });

    const pending = within(await screen.findByRole('region', { name: 'Pending changes' }));
    expect(await pending.findByText('$1,200.00')).toBeInTheDocument();
    expect(await pending.findByText('$1,310.00')).toBeInTheDocument();
    const [request] = vi.mocked(service.preview).mock.calls[0] ?? [];
    expect(request?.definition).toMatchObject({ aggregation: 'AVG' });
    expect(request?.timeRange).toEqual(vi.mocked(service.query).mock.calls[0]?.[0].timeRange);
  });

  it('asks for no preview when the user is not an admin', async () => {
    const { service } = setup({ get: getting(PENDING), query: vi.fn<SemanticService['query']>(async () => result(1200)) }, { isAdmin: false });

    expect(await screen.findByText('$1,200.00')).toBeInTheDocument();
    expect(service.preview).not.toHaveBeenCalled();
    expect(screen.queryByText('AVG(amount)')).not.toBeInTheDocument();
  });

  it('names the columns of the filters as the table does', async () => {
    const orders = { dbName: 'sales', name: 'orders', columns: [{ name: 'city', displayName: 'Ship city', type: 'string' }] };
    const schema = fakeSchemaService({
      getDatabase: vi.fn<SchemaService['getDatabase']>(async () => ({ name: 'sales', tables: [orders] }))
    });
    setup({ get: getting({ definition: definitionJson({ filters: [CITY_FILTER] }) }) }, { schema });

    expect(await screen.findByText(/^Ship city .* Hue$/)).toBeInTheDocument();
  });

  it('works for a broken metric whose table is gone', async () => {
    const schema = fakeSchemaService({
      getDatabase: vi.fn<SchemaService['getDatabase']>(async () => {
        throw new ApiError('database sales not found', 404, 'not_found');
      })
    });
    const { service } = setup(
      { get: getting({ status: 'broken', broken_reason: 'table sales.orders is gone', definition: definitionJson({ filters: [CITY_FILTER] }) }) },
      { schema }
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('table sales.orders is gone');
    expect(screen.getByText(/^city .* Hue$/)).toBeInTheDocument();
    expect(screen.getByLabelText('No value: table sales.orders is gone')).toBeInTheDocument();
    expect(service.query).not.toHaveBeenCalled();
  });

  it("names a ratio's parts and does not ask for a value one of them can't give", async () => {
    const parts = [aMetric({ id: 8, display_name: 'Cost' }), aMetric({ id: 9, display_name: 'Orders', definition: definitionJson({ time_field: undefined }) })];
    const { service } = setup({
      get: getting({ definition: { class_name: 'ratio', numerator_id: 8, denominator_id: 9 } }),
      list: vi.fn<SemanticService['list']>(async () => ({ total: 2, data: parts }))
    });

    expect(await screen.findByRole('link', { name: 'Cost' })).toHaveAttribute('href', '/data-warehouse/metrics/8');
    expect(screen.getByRole('link', { name: 'Orders' })).toBeInTheDocument();
    expect(screen.getByLabelText('No value: "Orders" has no time field')).toBeInTheDocument();
    expect(service.query).not.toHaveBeenCalled();
  });

  it('says so when the metric does not exist, with a way back', async () => {
    const { router, user } = setup({
      get: vi.fn<SemanticService['get']>(async () => {
        throw new ApiError('metric 7 not found', 404, 'not_found');
      })
    });

    expect(await screen.findByText('Metric not found')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Back to all metrics' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/metrics'));
  });

  it('certifies the pending changes and shows the metric as it is then', async () => {
    const get = vi.fn<SemanticService['get']>(async id => aMetricDetail({ id, definition: PENDING['pending_definition'] }));
    get.mockResolvedValueOnce(aMetricDetail({ id: 7, ...PENDING }));
    const { service, user } = setup({ get });

    const pending = within(await screen.findByRole('region', { name: 'Pending changes' }));
    await user.click(pending.getByRole('button', { name: 'Certify' }));

    expect(await screen.findByText('Revenue is certified')).toBeInTheDocument();
    expect(service.certify).toHaveBeenCalledWith([7]);
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Pending changes' })).not.toBeInTheDocument());
    expect(screen.getByText('AVG(amount)')).toBeInTheDocument();
  });

  it('shows why the server refused to certify', async () => {
    const certify = vi.fn<SemanticService['certify']>(async () => {
      throw refused("metric 'revenue' cannot be certified: column gone");
    });
    const { user } = setup({ certify, get: getting(PENDING) });

    await user.click(await screen.findByRole('button', { name: 'Certify' }));

    expect(await screen.findByText("metric 'revenue' cannot be certified: column gone")).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Pending changes' })).toBeInTheDocument();
  });

  it('discards the pending changes only after a confirmation', async () => {
    const { service, user } = setup({ get: getting(PENDING) });

    await user.click(await screen.findByRole('button', { name: 'Discard pending' }));
    const confirm = within(await screen.findByRole('dialog'));
    expect(service.discardPending).not.toHaveBeenCalled();
    await user.click(confirm.getByRole('button', { name: 'Discard' }));

    await waitFor(() => expect(service.discardPending).toHaveBeenCalledWith(7));
    expect(await screen.findByText('Pending changes discarded')).toBeInTheDocument();
  });
});

describe('deleting a metric', () => {
  it('deletes one that nothing uses after a plain confirmation, then goes to the list', async () => {
    const { router, service, user } = setup();

    const dialog = await openDelete(user);
    await user.click(await dialog.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/metrics'));
    expect(service.remove).toHaveBeenCalledWith(7, false);
    expect(await screen.findByText('Revenue was deleted')).toBeInTheDocument();
    // It is gone: asking for it again would fail.
    expect(service.get).toHaveBeenCalledOnce();
  });

  it('lists what would break and takes "Delete anyway"', async () => {
    const { service, user } = setup({
      usage: vi.fn<SemanticService['usage']>(async () => [WIDGET]),
      ratiosUsing: vi.fn<SemanticService['ratiosUsing']>(async () => [aMetric({ id: 20, display_name: 'Average order' })])
    });

    const dialog = await openDelete(user);
    expect(await dialog.findByText('Revenue by month')).toBeInTheDocument();
    expect(dialog.getByText('Sales')).toBeInTheDocument();
    expect(dialog.getByText('Average order')).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Delete anyway' }));

    await waitFor(() => expect(service.remove).toHaveBeenCalledWith(7, true));
  });

  it('asks the server again when the dialog opens, and offers nothing until it answers', async () => {
    const usage = vi.fn<SemanticService['usage']>(async () => []);
    const { user } = setup({ usage });
    await screen.findByRole('tab', { name: 'Linked widgets (0)' });
    let answer: (usages: MetricUsage[]) => void = () => undefined;
    usage.mockImplementationOnce(() => new Promise(resolve => (answer = resolve)));

    const dialog = await openDelete(user);
    expect(dialog.getByLabelText('Loading')).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument();
    answer([WIDGET]);

    expect(await dialog.findByText('Revenue by month')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Delete anyway' })).toBeInTheDocument();
  });

  it('does not offer to delete when it could not find out what uses the metric', async () => {
    const usage = vi.fn<SemanticService['usage']>(async () => []);
    const { user } = setup({ usage });
    await screen.findByRole('tab', { name: 'Linked widgets (0)' });
    usage.mockRejectedValueOnce(refused('cannot read dashboards'));

    const dialog = await openDelete(user);
    expect(await dialog.findByText('cannot read dashboards')).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: 'Try Again' }));
    expect(await dialog.findByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('shows what started using the metric meanwhile when the server refuses', async () => {
    const usage = vi.fn<SemanticService['usage']>(async () => []);
    const message = "metric 'revenue' is used by 1 widget(s); delete with force to remove it";
    const remove = vi.fn<SemanticService['remove']>(async () => {
      usage.mockResolvedValue([WIDGET]);
      throw refused(message);
    });
    const { router, user } = setup({ usage, remove });

    const dialog = await openDelete(user);
    await user.click(await dialog.findByRole('button', { name: 'Delete' }));

    expect(await dialog.findByText(message)).toBeInTheDocument();
    expect(await dialog.findByText('Revenue by month')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Delete anyway' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATH);
  });
});
