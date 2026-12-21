import { describe, expect, it } from 'vitest';
import { FakeRocketBi, catalog } from '../testing/fakeRocketBi.ts';
import { queryMetrics, type QueryInput } from './queryMetrics.ts';
import { guard } from './result.ts';

const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => [`c${i}`, i]);
const fake = (records: unknown[][] = [['north', 150]], extra: object = {}) =>
  new FakeRocketBi({
    'GET /semantic/catalog': catalog,
    'POST /semantic/query': { headers: ['region', 'doanh_thu'], records, query_setting: { class_name: 'table_chart_setting' }, ...extra }
  });
const run = (client: FakeRocketBi, input: QueryInput) => guard(() => queryMetrics(client, input));
const text = (r: { content: unknown[] }) => (r.content[0] as { text: string }).text;
const byRegion: QueryInput = { metrics: ['doanh_thu'], dimensions: [{ table: 'sales.customers', column: 'region' }] };

describe('query_metrics', () => {
  it('sends metric ids and table fields to /semantic/query', async () => {
    const client = fake();
    const result = await run(client, byRegion);

    expect(result.isError).toBeFalsy();
    const body = client.posted('/semantic/query')[0] as Record<string, unknown>;
    expect(body).toMatchObject({
      metric_ids: [7],
      dimensions: [{ field: { class_name: 'table_field', db_name: 'sales', tbl_name: 'customers', field_name: 'region', field_type: 'String' } }],
      chart_type: 'table'
    });
    expect(text(result)).toContain('| north | 150 |');
  });

  it('passes filters, the time range, a time grain and the chart type', async () => {
    const client = fake();
    await run(client, {
      metrics: ['doanh_thu'],
      dimensions: [{ table: 'sales.orders', column: 'created_at', time_grain: 'month' }],
      filters: [{ table: 'sales.customers', column: 'region', op: 'eq', value: 'north' }],
      time_range: { from: '2026-11-01', to: '2026-12-01' },
      chart_type: 'line'
    });

    expect(client.posted('/semantic/query')[0]).toMatchObject({
      dimensions: [{ field: { field_name: 'created_at', field_type: 'DateTime' }, time_grain: 'month' }],
      filters: [{ class_name: 'equal', value: 'north' }],
      time_range: { from: '2026-11-01', to: '2026-12-01' },
      chart_type: 'line'
    });
  });

  it('an unknown metric name fails naming it, without querying', async () => {
    const client = fake();
    const result = await run(client, { metrics: ['doanh_so'] });

    expect(result.isError).toBe(true);
    expect(text(result)).toContain('doanh_so');
    expect(text(result)).toContain('list_metrics');
    expect(client.posted('/semantic/query')).toHaveLength(0);
  });

  it('a dimension outside the tables of a metric fails naming the metric and the column, without querying', async () => {
    const client = fake();
    const result = await run(client, { metrics: ['doanh_thu', 'luot_truy_cap'], dimensions: [{ table: 'sales.customers', column: 'region' }] });

    expect(result.isError).toBe(true);
    expect(text(result)).toContain("metric 'luot_truy_cap' cannot be grouped by sales.customers.region");
    expect(client.posted('/semantic/query')).toHaveLength(0);
  });

  it('a column the table does not have fails', async () => {
    const result = await run(fake(), { metrics: ['doanh_thu'], dimensions: [{ table: 'sales.customers', column: 'city' }] });
    expect(text(result)).toContain("no column 'city'");
  });

  it('cuts many rows to 200 and says so', async () => {
    const result = await run(fake(rowsOf(201)), byRegion);
    const s = result.structuredContent as { rows: unknown[]; truncated: boolean; total_rows: number };

    expect(s.rows).toHaveLength(200);
    expect(s.truncated).toBe(true);
    expect(s.total_rows).toBe(201);
    expect(text(result)).toContain('Showing 200 of 201 rows');
  });

  it('returns a small result whole', async () => {
    const s = (await run(fake(rowsOf(5)), byRegion)).structuredContent as { rows: unknown[]; truncated: boolean; total_rows: number };
    expect(s).toMatchObject({ truncated: false, total_rows: 5 });
    expect(s.rows).toHaveLength(5);
  });

  it('a result larger than what the server is asked for has no exact total', async () => {
    const s = (await run(fake(rowsOf(5001)), byRegion)).structuredContent as { truncated: boolean; total_rows: number | null };
    expect(s).toMatchObject({ truncated: true, total_rows: null });
  });

  it('returns why a query cannot be saved', async () => {
    const reason = 'metrics from different base tables cannot be saved as one widget; save them as separate widgets';
    const result = await run(fake(undefined, { query_setting: null, unsavable_reason: reason }), byRegion);

    expect(result.structuredContent).toMatchObject({ query_setting: null, unsavable_reason: reason });
    expect(text(result)).toContain('Cannot be saved as a widget');
  });
});
