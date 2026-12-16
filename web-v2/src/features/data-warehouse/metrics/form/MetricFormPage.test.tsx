import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JsonObject } from '@/core/json/json';
import { SchemaService, type TableSchema } from '@/core/schema/SchemaService';
import type { MeasureExpr } from '@/core/semantic/MetricDefinition';
import { SemanticService } from '@/core/semantic/SemanticService';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { fakeSchemaService } from '@/features/dashboard/testing';
import { ApiError } from '@/shared/http/ApiError';
import { aMetric, aMetricDetail, anAdmin, definitionJson, fakeSemanticService } from '../testing';

// The panel has tests of its own; here only what the form gives it matters.
vi.mock('../preview/MetricPreviewPanel', () => ({
  MetricPreviewPanel: (props: object) => <pre data-testid="preview">{JSON.stringify(props)}</pre>
}));

const LEAVE = 'It looks like you have been editing something';
const PENDING_INFO = /Saving creates a pending version/;
const column = (name: string, type: string, displayName = name) => ({ name, displayName, type });
const TABLES: TableSchema[] = [
  {
    dbName: 'sales',
    name: 'orders',
    displayName: 'Orders',
    columns: [column('amount', 'double'), column('discount', 'double'), column('order_id', 'int64'), column('status', 'string', 'Status'), column('created_at', 'datetime')],
    calculatedColumns: [column('net', 'double', 'Net')]
  },
  { dbName: 'sales', name: 'returns', displayName: 'Returns', columns: [column('amount', 'double'), column('returned_at', 'date')] }
];
const AMOUNT: MeasureExpr = { kind: 'column', column: 'amount' };
const NET: MeasureExpr = { kind: 'binary', op: '-', left: AMOUNT, right: { kind: 'column', column: 'discount' } };
const NO_COST = "column 'cost' not found in sales.orders at position 9";
const PAID = {
  class_name: 'equal',
  field: { class_name: 'table_field', db_name: 'sales', tbl_name: 'orders', field_name: 'status', field_type: 'string' },
  value: 'paid'
};

const parseMeasure: SemanticService['parseMeasure'] = async (_dbName, _tblName, expression) => {
  if (expression.includes('cost')) throw new ApiError(NO_COST, 400, 'bad_request');
  return expression === 'amount - discount' ? NET : { kind: 'column', column: expression };
};

function open(path: string, overrides: Partial<SemanticService> = {}) {
  const semantic = fakeSemanticService({ parseMeasure: vi.fn<SemanticService['parseMeasure']>(parseMeasure), ...overrides });
  const schema = fakeSchemaService({
    listDatabases: vi.fn<SchemaService['listDatabases']>(async () => [{ name: 'sales', displayName: 'Sales' }]),
    getDatabase: vi.fn<SchemaService['getDatabase']>(async name => ({ name, tables: TABLES }))
  });
  const router = renderAppAt(path, fakeAuthenticationService({}, anAdmin()), [
    di => {
      di.bindValue(SemanticService, semantic);
      di.bindValue(SchemaService, schema);
    }
  ]);
  return { semantic, schema, router, user: userEvent.setup() };
}

/** The form on metric 7, whose server JSON is `metricJson` with `overrides`. */
async function openEdit(overrides: JsonObject = {}, services: Partial<SemanticService> = {}) {
  const get = vi.fn<SemanticService['get']>(async id => aMetricDetail({ id, ...overrides }));
  const opened = open('/data-warehouse/metrics/7/edit', { get, ...services });
  await screen.findByLabelText('Display name');
  return opened;
}

type User = ReturnType<typeof userEvent.setup>;

const save = () => screen.getByRole('button', { name: /Save/ });
const field = (name: string) => screen.getByRole('combobox', { name });
const preview = () => JSON.parse(screen.getByTestId('preview').textContent ?? '{}') as { definition?: JsonObject; format?: string; isChecking?: boolean; runningMetricId?: number };

async function pick(user: User, select: string, option: string) {
  await user.click(field(select));
  // The last popup opened; those closed stay in the page, hidden.
  await user.click((await screen.findAllByTitle(option)).at(-1)!);
}

async function retype(user: User, input: HTMLElement, text: string) {
  await user.clear(input);
  await user.type(input, text);
}

beforeEach(() => saveSession('ssid-1', 60));
afterEach(() => clearSession());

// Whole pages with antd inputs are slow in jsdom.
describe('MetricFormPage, a new metric', { timeout: 30_000 }, () => {
  it('creates a simple metric and opens it without asking to leave', async () => {
    const { semantic, router, user } = open('/data-warehouse/metrics/new');
    await user.type(await screen.findByLabelText('Display name'), 'Doanh thu thuần');
    expect(screen.getByLabelText('Code')).toHaveValue('doanh_thu_thuan');

    await pick(user, 'Database', 'Sales');
    await pick(user, 'Table', 'Orders');
    await user.type(field('Formula'), 'amount - discount');
    await pick(user, 'Time field', 'created_at');
    await waitFor(() => expect(preview().definition).toMatchObject({ measure: NET, timeField: 'created_at' }));
    await user.click(save());

    await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/metrics/7'));
    expect(semantic.create).toHaveBeenCalledExactlyOnceWith({
      name: 'doanh_thu_thuan',
      displayName: 'Doanh thu thuần',
      description: '',
      synonyms: [],
      format: 'number',
      direction: 'neutral',
      targets: [],
      definition: { kind: 'simple', dbName: 'sales', tblName: 'orders', measure: NET, aggregation: 'SUM', filters: [], timeField: 'created_at' }
    });
    expect(screen.queryByText(LEAVE)).not.toBeInTheDocument();
    expect(await screen.findByText(/has been saved/)).toBeInTheDocument();
  });

  it('keeps a code typed by hand when the display name changes', async () => {
    const { user } = open('/data-warehouse/metrics/new');
    const name = await screen.findByLabelText('Display name');
    await user.type(name, 'Sales');
    await retype(user, screen.getByLabelText('Code'), 'gmv');
    await user.type(name, ' total');

    expect(screen.getByLabelText('Code')).toHaveValue('gmv');
  });

  it('names what is missing and keeps what was typed', async () => {
    const { semantic, user } = open('/data-warehouse/metrics/new');
    await user.type(await screen.findByLabelText('Display name'), '売上');
    await user.click(save());

    expect(await screen.findByText(/Use lowercase letters/)).toBeInTheDocument();
    expect(screen.getByText('Table is required!')).toBeInTheDocument();
    expect(screen.getByText('Formula is required!')).toBeInTheDocument();
    expect(screen.getByLabelText('Display name')).toHaveValue('売上');
    expect(semantic.create).not.toHaveBeenCalled();
  });

  it('asks before leaving with unsaved changes', async () => {
    const { router, user } = open('/data-warehouse/metrics/new');
    await user.type(await screen.findByLabelText('Display name'), 'Sales');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(await screen.findByRole('dialog', { name: LEAVE })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/data-warehouse/metrics/new');
    await user.click(screen.getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/metrics'));
  });

  it('shows a refusal under the field it is about, or on top, and lets the user go on', async () => {
    const create = vi.fn<SemanticService['create']>(async () => aMetric());
    create.mockRejectedValueOnce(new ApiError("metric 'conversion' already exists", 400, 'bad_request'));
    create.mockRejectedValueOnce(new ApiError('Database is down', 500, 'internal'));
    const list = vi.fn<SemanticService['list']>(async () => ({ total: 1, data: [aMetric({ id: 1 })] }));
    const { router, user } = open('/data-warehouse/metrics/new', { create, list });
    await user.type(await screen.findByLabelText('Display name'), 'Conversion');
    await user.click(screen.getByRole('radio', { name: 'Ratio' }));
    await pick(user, 'Numerator', 'Revenue (revenue)');
    await pick(user, 'Denominator', 'Revenue (revenue)');

    await user.click(save());
    expect(await screen.findByText("metric 'conversion' already exists")).toBeInTheDocument();
    expect(screen.queryByText('The metric could not be saved')).not.toBeInTheDocument();

    await retype(user, screen.getByLabelText('Code'), 'conversion_rate');
    await waitFor(() => expect(screen.queryByText("metric 'conversion' already exists")).not.toBeInTheDocument());
    await user.click(save());
    expect(await screen.findByText('Database is down')).toBeInTheDocument();
    expect(screen.getByText('The metric could not be saved')).toBeInTheDocument();

    await user.click(save());
    await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/metrics/7'));
    expect(create.mock.lastCall?.[0]).toMatchObject({ name: 'conversion_rate', definition: { kind: 'ratio', numeratorId: 1, denominatorId: 1 } });
  });
});

describe('MetricFormPage, the formula', { timeout: 30_000 }, () => {
  it('shows what the server says is wrong and locks Save until it is fixed', async () => {
    const { user } = await openEdit();
    await retype(user, field('Formula'), 'amount - cost');
    expect(save()).toBeDisabled();

    expect(await screen.findByText(NO_COST)).toBeInTheDocument();
    expect(save()).toBeDisabled();
    expect(preview().definition).toBeUndefined();

    await retype(user, field('Formula'), 'amount - discount');
    await waitFor(() => expect(save()).toBeEnabled());
    expect(screen.queryByText(NO_COST)).not.toBeInTheDocument();
    expect(preview().definition).toMatchObject({ measure: NET });
  });

  it('tells the preview that the formula is being checked, without the definition from before', async () => {
    const answers: ((measure: MeasureExpr) => void)[] = [];
    const { user } = await openEdit(
      {},
      {
        parseMeasure: vi.fn<SemanticService['parseMeasure']>((_db, _table, expression) =>
          expression === 'amount' ? Promise.resolve(AMOUNT) : new Promise(resolve => answers.push(resolve))
        )
      }
    );
    await waitFor(() => expect(preview()).toMatchObject({ definition: { measure: AMOUNT }, isChecking: false }));

    // While waiting for a pause in the typing, and while the server reads it.
    await user.type(field('Formula'), ' - discount');
    expect(preview().definition).toBeUndefined();
    expect(preview().isChecking).toBe(true);
    await waitFor(() => expect(answers).toHaveLength(1));
    expect(preview().definition).toBeUndefined();
    expect(preview().isChecking).toBe(true);
    expect(save()).toBeDisabled();

    answers[0]!(NET);
    await waitFor(() => expect(preview()).toMatchObject({ definition: { measure: NET }, isChecking: false }));

    // Nothing to check: something else is missing.
    await user.clear(field('Formula'));
    expect(preview()).toMatchObject({ isChecking: false });
    expect(preview().definition).toBeUndefined();
  });

  it('completes the column being typed and leaves the rest', async () => {
    const { user } = await openEdit();
    await retype(user, field('Formula'), 'amount - disc');
    await user.click(await screen.findByTitle('discount'));
    expect(field('Formula')).toHaveValue('amount - discount');
  });

  it('leaves the caret after a column picked in the middle of the formula', async () => {
    const { user } = await openEdit();
    await retype(user, field('Formula'), ' - discount');
    await user.keyboard('{Home}amo');
    await user.click(await screen.findByTitle('amount'));
    await user.keyboard(' * 2');

    expect(field('Formula')).toHaveValue('amount * 2 - discount');
  });

  it('keeps the formula as typed on Enter', async () => {
    const { user } = await openEdit();
    await retype(user, field('Formula'), 'amount - disc{Enter}');

    expect(field('Formula')).toHaveValue('amount - disc');
  });

  it('drops the filters and the time field of another table, and checks the formula on the new one', async () => {
    const { semantic, user } = await openEdit({ definition: definitionJson({ filters: [PAID] }) });
    expect(await screen.findByText('Status equal paid')).toBeInTheDocument();
    await pick(user, 'Table', 'Returns');

    expect(screen.queryByText('Status equal paid')).not.toBeInTheDocument();
    expect(field('Formula')).toHaveValue('amount');
    expect(preview().definition).toBeUndefined();
    await waitFor(() => expect(semantic.parseMeasure).toHaveBeenLastCalledWith('sales', 'returns', 'amount', expect.any(AbortSignal)));
    await waitFor(() => expect(preview().definition).toMatchObject({ tblName: 'returns', filters: [] }));
    expect(preview().definition).not.toHaveProperty('timeField');
  });
});

describe('MetricFormPage, an existing metric', { timeout: 30_000 }, () => {
  it('opens clean, with the code read only, and can be left without a question', async () => {
    const { router, user } = await openEdit();

    expect(screen.getByLabelText('Code')).toHaveValue('revenue');
    expect(screen.getByLabelText('Code')).toHaveAttribute('readonly');
    await waitFor(() => expect(preview()).toEqual({ definition: expect.objectContaining({ measure: AMOUNT }), format: 'currency:USD', isChecking: false, runningMetricId: 7 }));
    expect(save()).toBeDisabled();
    expect(screen.queryByText(PENDING_INFO)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/metrics/7'));
    expect(screen.queryByText(LEAVE)).not.toBeInTheDocument();
  });

  it('sends only the description when only that changed', async () => {
    const { semantic, router, user } = await openEdit({ definition: definitionJson({ filters: [PAID] }) });
    await retype(user, screen.getByLabelText('Description'), 'All money in');
    expect(screen.queryByText(PENDING_INFO)).not.toBeInTheDocument();
    await user.click(save());

    await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/metrics/7'));
    expect(semantic.update).toHaveBeenCalledExactlyOnceWith(7, { description: 'All money in' });
  });

  it('saves a new target once, when it has a value', async () => {
    const update = vi.fn<SemanticService['update']>(() => new Promise(() => {}));
    const { user } = await openEdit({ targets: [] }, { update });
    await user.click(screen.getByRole('button', { name: /Add target/ }));
    await user.click(save());
    expect(await screen.findByText('Value is required!')).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Value of target 1'), '1200');
    await user.click(save());
    await waitFor(() => expect(update).toHaveBeenCalled());
    await user.click(save());
    expect(update).toHaveBeenCalledExactlyOnceWith(7, { targets: [{ grain: 'month', value: 1200 }] });
  });

  it('can be saved when its formula no longer reads, as long as it is not changed', async () => {
    const { semantic, user } = await openEdit({
      status: 'broken',
      broken_reason: "column 'cost' not found",
      definition: definitionJson({ measure: { class_name: 'column', column: 'cost' } })
    });
    expect(await screen.findByText(NO_COST)).toBeInTheDocument();
    expect(screen.getByText("column 'cost' not found")).toBeInTheDocument();
    await retype(user, screen.getByLabelText('Description'), 'Broken for now');
    await user.click(save());

    await waitFor(() => expect(semantic.update).toHaveBeenCalledWith(7, { description: 'Broken for now' }));
  });

  it('warns that a new definition of a certified metric waits for approval', async () => {
    const { semantic, user } = await openEdit();
    await pick(user, 'Aggregation', 'AVG');
    expect(await screen.findByText(PENDING_INFO)).toBeInTheDocument();
    await user.click(save());

    await waitFor(() => expect(semantic.update).toHaveBeenCalledWith(7, { definition: expect.objectContaining({ aggregation: 'AVG', timeField: 'created_at' }) }));
  });

  it('does not warn for a draft, which has no running version to compare with', async () => {
    const { user } = await openEdit({ status: 'draft', published_version_id: undefined, definition: undefined, draft_definition: definitionJson() });
    await pick(user, 'Aggregation', 'AVG');
    await waitFor(() => expect(save()).toBeEnabled());

    expect(screen.queryByText(PENDING_INFO)).not.toBeInTheDocument();
    expect(preview()).not.toHaveProperty('runningMetricId');
  });

  it('edits the pending version, and says so', async () => {
    const { semantic, user } = await openEdit({
      pending_version_id: 12,
      pending_definition: definitionJson({
        measure: { class_name: 'binary', op: '-', left: { class_name: 'column', column: 'amount' }, right: { class_name: 'column', column: 'discount' } }
      })
    });

    expect(screen.getByText(/You are editing the pending version/)).toBeInTheDocument();
    expect(field('Formula')).toHaveValue('amount - discount');
    await retype(user, screen.getByLabelText('Description'), 'x');
    await user.click(save());
    await waitFor(() => expect(semantic.update).toHaveBeenCalledWith(7, { description: 'x' }));
  });

  it('flags a time field the table no longer has', async () => {
    await openEdit({ definition: definitionJson({ time_field: 'paid_at' }) });

    expect(await screen.findByText(/paid_at is not a date column of this table/)).toBeInTheDocument();
    expect(screen.getByTitle('paid_at')).toBeInTheDocument();
  });

  it('names a broken part of a ratio, with what is wrong', async () => {
    const list = vi.fn<SemanticService['list']>(async () => ({
      total: 3,
      data: [
        aMetric({ id: 1, name: 'cost', display_name: 'Cost', status: 'broken', broken_reason: 'table gone' }),
        aMetric({ id: 2, name: 'visits', display_name: 'Visits', definition: definitionJson({ tbl_name: 'visits' }) }),
        aMetric({ id: 7 })
      ]
    }));
    const { user } = await openEdit({ definition: { class_name: 'ratio', numerator_id: 1, denominator_id: 99 } }, { list });

    expect(await screen.findByText('This metric is broken: table gone')).toBeInTheDocument();
    expect(screen.getByTitle('Cost (cost)')).toBeInTheDocument();
    expect(screen.getByText('This metric was deleted or is no longer a simple metric')).toBeInTheDocument();

    await user.click(field('Denominator'));
    expect((await screen.findAllByRole('option')).length).toBeGreaterThan(0);
    expect(screen.getByTitle('Visits (visits)')).toBeInTheDocument();
    expect(screen.queryByTitle('Revenue (revenue)')).not.toBeInTheDocument();
    await user.click(screen.getByTitle('Visits (visits)'));
    expect(await screen.findByText('Works in the catalog and chatbot, but cannot be used in widgets yet')).toBeInTheDocument();
  });

  it('keeps what was typed for a simple metric while looking at a ratio', async () => {
    const { user } = await openEdit();
    await user.click(screen.getByRole('radio', { name: 'Ratio' }));
    expect(screen.queryByRole('combobox', { name: 'Formula' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Simple' }));

    expect(field('Formula')).toHaveValue('amount');
    await waitFor(() => expect(save()).toBeDisabled());
  });

  it('leaves a definition it cannot read alone', async () => {
    const { semantic, user } = await openEdit({ definition: { class_name: 'cumulative' } });

    expect(screen.getByText(/definition can't be edited here/)).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Ratio' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('preview')).not.toBeInTheDocument();
    await retype(user, screen.getByLabelText('Description'), 'x');
    await user.click(save());
    await waitFor(() => expect(semantic.update).toHaveBeenCalledWith(7, { description: 'x' }));
  });

  it('says when the metric does not exist', async () => {
    open('/data-warehouse/metrics/7/edit', { get: vi.fn<SemanticService['get']>(async () => Promise.reject(new ApiError('metric 7 not found', 404, 'not_found'))) });

    expect(await screen.findByText(/This metric does not exist/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Edit metric' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try Again' })).not.toBeInTheDocument();
  });

  it('can try again when the metric did not load', async () => {
    const get = vi.fn<SemanticService['get']>(async id => aMetricDetail({ id }));
    get.mockRejectedValueOnce(new ApiError('Timeout', 500, 'timeout'));
    const { user } = open('/data-warehouse/metrics/7/edit', { get });
    await user.click(await screen.findByRole('button', { name: 'Try Again' }));

    expect(await screen.findByLabelText('Display name')).toHaveValue('Revenue');
  });

  it('starts over when another metric is opened', async () => {
    const { router } = await openEdit();
    await router.navigate('/data-warehouse/metrics/new');

    await waitFor(() => expect(screen.getByLabelText('Display name')).toHaveValue(''));
  });
});

describe('MetricFormPage, filters', { timeout: 30_000 }, () => {
  it('edits them with the conditions and columns a metric can use, and clears them', async () => {
    const { semantic, user } = await openEdit({ definition: definitionJson({ filters: [PAID] }) });
    await user.click(await screen.findByRole('button', { name: 'Edit filters' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Edit filter Status' }));
    await user.click(await screen.findByRole('combobox', { name: 'Condition' }));
    expect(await screen.findByTitle('not equal')).toBeInTheDocument();
    expect(screen.queryByTitle('like')).not.toBeInTheDocument();
    await user.click(screen.getByTitle('not equal'));
    await user.click(screen.getAllByRole('button', { name: 'Apply' }).find(button => !dialog.contains(button))!);

    await user.click(within(dialog).getByRole('button', { name: /And/ }));
    expect(await screen.findByRole('menuitem', { name: 'amount' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Net' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'amount' }));
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(await within(dialog).findByText('Give every condition a value, or remove it')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'More actions for filter amount' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }));
    await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Status not equal paid')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.queryByText('Status not equal paid')).not.toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(semantic.update).toHaveBeenCalledWith(7, { definition: expect.objectContaining({ filters: [] }) }));
  });

  it('says plainly that applying would drop what the editor cannot show', async () => {
    const nested = { class_name: 'or', conditions: [PAID, { ...PAID, value: 'sent' }] };
    const { user } = await openEdit({ definition: definitionJson({ filters: [PAID, nested] }) });
    await user.click(await screen.findByRole('button', { name: 'Edit filters' }));

    const warning = await within(await screen.findByRole('dialog')).findByRole('alert');
    expect(warning).toHaveTextContent(/1 condition can't be edited here\. Apply removes it, which changes the metric's value/);
    expect(warning).not.toHaveTextContent(/policy/);
  });
});
