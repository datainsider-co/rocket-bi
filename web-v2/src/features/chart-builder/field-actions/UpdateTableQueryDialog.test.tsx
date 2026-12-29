import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProviders } from '@/app/AppProviders';
import { createQueryClient } from '@/app/queryClient';
import { ConnectionService } from '@/core/connection/ConnectionService';
import { createContainer } from '@/core/di/Container';
import { HttpQueryService, QueryService } from '@/core/query/QueryService';
import { DatabaseService } from '@/core/schema/DatabaseService';
import { HttpSchemaEditService, SchemaEditService } from '@/core/schema/SchemaEditService';
import { SchemaService, type TableSchema } from '@/core/schema/SchemaService';
import { fakeSchemaService } from '@/features/dashboard/testing';
import { fakeConnectionService } from '@/features/data-source/testing';
import { fakeDatabaseService } from '@/features/data-warehouse/testing';
import type { CodeEditorProps } from '@/shared/code-editor/CodeEditor';
import { HttpClientBuilder } from '@/shared/http/HttpClientBuilder';
import { UpdateTableQueryDialog } from './UpdateTableQueryDialog';
import type { ViewQueryUpdate } from './updateViewQuery';

const editor = vi.hoisted(() => ({ selected: '' }));

// Monaco doesn't run in jsdom: a textarea stands in for the editor, adding inserted text at its end.
vi.mock('@/shared/code-editor/LazyCodeEditor', async () => {
  const { useImperativeHandle } = await import('react');
  return {
    LazyCodeEditor: ({ value, onChange, ariaLabel, handleRef }: CodeEditorProps) => {
      useImperativeHandle(handleRef, () => ({ insertText: text => onChange(value + text), selectedText: () => editor.selected }), [value, onChange]);
      return <textarea aria-label={ariaLabel} value={value} onChange={event => onChange(event.target.value)} />;
    }
  };
});

const VIEW_QUERY = 'select * from sample_v2.sales';
const view: TableSchema = {
  dbName: 'sample_v2',
  name: 'sales_view',
  displayName: 'Sales View',
  tableType: 'view',
  query: VIEW_QUERY,
  columns: [{ name: 'region', displayName: 'region', type: 'string' }]
};
const sales: TableSchema = { dbName: 'sample_v2', name: 'sales', columns: [{ name: 'Order Date', displayName: 'Order Date', type: 'datetime' }] };

const resultOf = (value: string) =>
  Response.json({
    class_name: 'json_table_response',
    headers: [{ key: '0', label: 'region', is_group_by: false, is_text_left: true }],
    records: [{ '0': value }],
    total: 1
  });
const refused = (message: string) => Response.json({ message }, { status: 400 });
const updated = () => Response.json({ name: 'sales_view', db_name: 'sample_v2', display_name: 'Sales View', columns: [], query: '', table_type: 'view' });

interface SetupOptions {
  table?: TableSchema;
  /** The server's answer to `chart/query`. */
  run?: (sql: string) => Response | Promise<Response>;
  /** The server's answer to `from_query`. */
  update?: () => Response;
  queryClient?: ReturnType<typeof createQueryClient>;
}

/** The dialog on the real services, over a fake `fetch`: what counts is what is sent. */
function setup({ table = view, run = () => resultOf('Asia'), update = updated, queryClient = createQueryClient() }: SetupOptions = {}) {
  editor.selected = '';
  const runs: string[] = [];
  const updates: { url: string; body: unknown }[] = [];
  const http = new HttpClientBuilder('http://api')
    .withFetch(async (request: Request) => {
      const body = (await request.clone().json()) as { query_setting: { sql: string } };
      if (request.url === 'http://api/chart/query') {
        runs.push(body.query_setting.sql);
        return run(body.query_setting.sql);
      }
      updates.push({ url: request.url, body });
      return update();
    })
    .build();
  const schema = fakeSchemaService({ getDatabase: vi.fn<SchemaService['getDatabase']>(async () => ({ name: 'sample_v2', tables: [sales, view] })) });
  const container = createContainer([
    di => {
      di.bindValue(QueryService, new HttpQueryService(http));
      di.bindValue(SchemaEditService, new HttpSchemaEditService(http));
      di.bindValue(SchemaService, schema);
      di.bindValue(DatabaseService, fakeDatabaseService());
      di.bindValue(ConnectionService, fakeConnectionService());
    }
  ]);
  const onSaved = vi.fn<(update: ViewQueryUpdate) => void>();
  // The app renders in StrictMode, which mounts everything twice.
  const { unmount } = render(
    <StrictMode>
      <AppProviders queryClient={queryClient} container={container}>
        <UpdateTableQueryDialog table={table} tables={[sales, view]} onSaved={onSaved} onCancel={() => {}} />
      </AppProviders>
    </StrictMode>
  );
  return { runs, updates, onSaved, unmount, user: userEvent.setup() };
}

const queryField = () => screen.findByRole('textbox', { name: 'Query' });

async function retype(user: ReturnType<typeof userEvent.setup>, text: string) {
  const field = await queryField();
  await user.clear(field);
  await user.type(field, text);
}

describe('UpdateTableQueryDialog', { timeout: 15_000 }, () => {
  it("runs the view's query on open, once", async () => {
    const { runs } = setup();

    expect(await screen.findByText('Asia')).toBeInTheDocument();
    expect(await queryField()).toHaveValue(VIEW_QUERY);
    expect(runs).toEqual([VIEW_QUERY]);
  });

  it('runs it again when the dialog opens again', async () => {
    const queryClient = createQueryClient();
    const first = setup({ queryClient });
    await screen.findByText('Asia');
    first.unmount();

    const { runs } = setup({ queryClient, run: () => resultOf('Europe') });

    expect(await screen.findByText('Europe')).toBeInTheDocument();
    expect(runs).toEqual([VIEW_QUERY]);
  });

  it('runs nothing on open for a table without a query', async () => {
    const { runs } = setup({ table: { ...view, query: undefined } });

    expect(await queryField()).toHaveValue('');
    expect(screen.getByText(/Write your SQL query above/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Execute/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled();
    expect(runs).toEqual([]);
  });

  it('a click on a table puts its name in', async () => {
    const { user } = setup({ table: { ...view, query: 'select * from ' } });
    const field = await queryField();

    await user.click(await screen.findByRole('button', { name: 'sales' }));

    expect(field).toHaveValue('select * from sample_v2.sales');
  });

  it('a click on a column quotes a name with a space', async () => {
    const { user } = setup({ table: { ...view, query: 'select ' } });
    const field = await queryField();

    await user.click(await screen.findByRole('button', { name: 'Open sales' }));
    await user.click(within(screen.getByRole('list', { name: 'Columns of sales' })).getByRole('button', { name: /Order Date/ }));

    expect(field).toHaveValue('select `Order Date`');
  });

  it('offers nothing but the names in its tree', async () => {
    setup();
    await screen.findByRole('button', { name: 'sales' });

    expect(screen.queryByRole('button', { name: 'Create database' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Actions of/ })).not.toBeInTheDocument();
  });

  it('Execute runs the edited query, which typing did not', async () => {
    const { runs, user } = setup();
    await screen.findByText('Asia');
    await retype(user, 'select 1');
    expect(runs).toEqual([VIEW_QUERY]);

    await user.click(screen.getByRole('button', { name: /Execute/ }));

    await waitFor(() => expect(runs).toEqual([VIEW_QUERY, 'select 1']));
  });

  it('Execute runs the same query again, or only the selected text', async () => {
    const { runs, user } = setup();
    await screen.findByText('Asia');
    await queryField();

    await user.click(screen.getByRole('button', { name: /Execute/ }));
    await waitFor(() => expect(runs).toEqual([VIEW_QUERY, VIEW_QUERY]));
    editor.selected = 'select 2';
    await user.click(screen.getByRole('button', { name: /Execute/ }));

    await waitFor(() => expect(runs).toEqual([VIEW_QUERY, VIEW_QUERY, 'select 2']));
  });

  it('keeps the last run’s result when an older one answers late', async () => {
    const answers = new Map<string, (response: Response) => void>();
    const { user } = setup({ run: sql => new Promise(resolve => answers.set(sql, resolve)) });
    await waitFor(() => expect(answers.has(VIEW_QUERY)).toBe(true));
    await retype(user, 'select 1');
    await user.click(screen.getByRole('button', { name: /Execute/ }));
    await waitFor(() => expect(answers.has('select 1')).toBe(true));

    answers.get('select 1')?.(resultOf('new row'));
    expect(await screen.findByText('new row')).toBeInTheDocument();
    answers.get(VIEW_QUERY)?.(resultOf('old row'));
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(screen.getByText('new row')).toBeInTheDocument();
    expect(screen.queryByText('old row')).not.toBeInTheDocument();
  });

  it('shows why a run failed in the result area, and can still update', async () => {
    const { updates, onSaved, user } = setup({ run: () => refused("Table 'nope' doesn't exist") });

    const result = await screen.findByRole('region', { name: 'Result' });
    expect(await within(result).findByRole('alert')).toHaveTextContent("Table 'nope' doesn't exist");
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    await queryField();
    await user.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(updates).toHaveLength(1);
  });

  it('Update posts the query', async () => {
    const { updates, onSaved, user } = setup();
    await retype(user, 'select region from sample_v2.sales');

    await user.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSaved.mock.calls[0]?.[0]).toMatchObject({ table: { name: 'sales_view' }, lost: [] });
    expect(updates).toEqual([
      {
        url: 'http://api/databases/sample_v2/tables/from_query',
        body: { tbl_name: 'sales_view', display_name: 'Sales View', query: 'select region from sample_v2.sales', table_type: 'view', is_override: true }
      }
    ]);
  });

  it("keeps the dialog open with the server's message when refused", async () => {
    const { onSaved, user } = setup({ update: () => refused("Unknown column 'nope'") });
    await retype(user, 'select nope');

    await user.click(screen.getByRole('button', { name: 'Update' }));

    expect(await screen.findByText("Unknown column 'nope'")).toBeInTheDocument();
    expect(await queryField()).toHaveValue('select nope');
    expect(within(screen.getByRole('region', { name: 'Result' })).getByText('Asia')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('keeps the note about measures', async () => {
    setup();
    expect(await screen.findByText(/Its measures and calculated fields are kept/)).toBeInTheDocument();
  });
});
