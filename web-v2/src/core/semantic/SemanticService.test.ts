import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/http/ApiError';
import { fakeHttp, type Reply } from '@/test/fakeHttp';
import { Metric, type MetricInput } from './Metric';
import type { MetricDefinition } from './MetricDefinition';
import { HttpSemanticService } from './SemanticService';

function setup(...replies: Reply[]) {
  const { http, requests } = fakeHttp(...replies);
  return { service: new HttpSemanticService(http), requests };
}

const REVENUE = {
  id: 5,
  name: 'revenue',
  display_name: 'Revenue',
  description: '',
  synonyms: [],
  direction: 'neutral',
  status: 'draft',
  targets: [],
  source: 'manual',
  updated_by: 'root',
  updated_at: 1765800000000
};
const DEFINITION: MetricDefinition = {
  kind: 'simple',
  dbName: 'sales',
  tblName: 'orders',
  measure: { kind: 'column', column: 'amount' },
  aggregation: 'SUM',
  filters: [],
  timeField: 'created_at'
};
const DEFINITION_JSON = {
  class_name: 'simple',
  db_name: 'sales',
  tbl_name: 'orders',
  measure: { class_name: 'column', column: 'amount' },
  aggregation: 'SUM',
  filters: [],
  time_field: 'created_at'
};
const INPUT: MetricInput = {
  name: 'revenue',
  displayName: 'Revenue',
  description: '',
  synonyms: [],
  direction: 'neutral',
  definition: DEFINITION,
  targets: []
};
const NOVEMBER = { from: '2026-11-01', to: '2026-12-01' };

describe('HttpSemanticService', () => {
  it('lists metrics by status and widget count', async () => {
    const { service, requests } = setup({ body: { total: 31, data: [{ ...REVENUE, definition: DEFINITION_JSON }] } });

    const page = await service.list({ status: 'draft', sort: 'widget_count', from: 0, size: 20 });

    expect(requests).toEqual([
      { method: 'GET', url: 'http://api.test/semantic/metrics?status=draft&sort=widget_count&from=0&size=20', body: undefined }
    ]);
    expect(page.total).toBe(31);
    expect(page.data[0]).toBeInstanceOf(Metric);
    expect(page.data[0]).toMatchObject({ id: 5, displayName: 'Revenue', definition: DEFINITION });
  });

  it('sends a keyword, but not an empty one', async () => {
    const { service, requests } = setup({ body: { total: 0, data: [] } });

    await service.list({ keyword: 'doanh thu', from: 20, size: 10 });
    await service.list({ keyword: '', from: 0, size: 10 });

    expect(requests.map(request => request.url)).toEqual([
      'http://api.test/semantic/metrics?keyword=doanh+thu&from=20&size=10',
      'http://api.test/semantic/metrics?from=0&size=10'
    ]);
  });

  it('keeps the rest of the list when one metric has a definition it does not recognise', async () => {
    const odd = { ...REVENUE, id: 6, definition: { class_name: 'cumulative' } };
    const { service } = setup({ body: { total: 2, data: [odd, { ...REVENUE, definition: DEFINITION_JSON }] } });

    const { data } = await service.list({ from: 0, size: 20 });

    expect(data.map(metric => [metric.id, metric.definition?.kind])).toEqual([
      [6, undefined],
      [5, 'simple']
    ]);
  });

  it('gets a metric with its versions', async () => {
    const { service, requests } = setup({
      body: {
        metric: { ...REVENUE, published_version_id: 9 },
        versions: [{ id: 9, metric_id: 5, definition: DEFINITION_JSON, created_by: 'root', created_at: 1 }]
      }
    });

    const detail = await service.get(5);

    expect(requests[0]).toEqual({ method: 'GET', url: 'http://api.test/semantic/metrics/5', body: undefined });
    expect(detail.metric).toMatchObject({ id: 5, publishedVersionId: 9 });
    expect(detail.versions).toEqual([{ id: 9, metricId: 5, definition: DEFINITION, createdBy: 'root', createdAt: 1 }]);
  });

  it('creates a metric', async () => {
    const { service, requests } = setup({ body: REVENUE });

    const created = await service.create(INPUT);

    expect(requests[0]).toEqual({
      method: 'POST',
      url: 'http://api.test/semantic/metrics',
      body: {
        name: 'revenue',
        display_name: 'Revenue',
        description: '',
        synonyms: [],
        direction: 'neutral',
        definition: DEFINITION_JSON,
        targets: []
      }
    });
    expect(created).toMatchObject({ id: 5, name: 'revenue' });
  });

  it('updates only the fields given, and never the name', async () => {
    const { service, requests } = setup({ body: REVENUE });

    await service.update(5, { name: 'renamed', displayName: 'Net revenue' });

    expect(requests[0]).toEqual({
      method: 'PUT',
      url: 'http://api.test/semantic/metrics/5',
      body: { display_name: 'Net revenue' }
    });
  });

  it.each([true, false])('removes a metric with force=%s', async force => {
    const { service, requests } = setup({ body: true });

    await service.remove(5, force);

    expect(requests[0]).toEqual({ method: 'DELETE', url: `http://api.test/semantic/metrics/5?force=${force}`, body: undefined });
  });

  it('certifies metrics', async () => {
    const { service, requests } = setup({ body: { metrics: [{ ...REVENUE, status: 'certified' }] } });

    const certified = await service.certify([5]);

    expect(requests[0]).toEqual({ method: 'POST', url: 'http://api.test/semantic/metrics/certify', body: { ids: [5] } });
    expect(certified.map(metric => metric.status)).toEqual(['certified']);
  });

  it('discards a pending version', async () => {
    const { service, requests } = setup({ body: REVENUE });

    const metric = await service.discardPending(5);

    expect(requests[0]).toMatchObject({ method: 'POST', url: 'http://api.test/semantic/metrics/5/discard_pending' });
    expect(metric.pendingVersionId).toBeUndefined();
  });

  it('scans and reads the report', async () => {
    const { service, requests } = setup({
      body: { created: 1, evidence_updated: 2, broken: 3, recovered: 4, cardinalities_inferred: 5, skipped_widgets: 6 }
    });

    const report = await service.scan();

    expect(requests[0]).toMatchObject({ method: 'POST', url: 'http://api.test/semantic/metrics/scan' });
    expect(report).toEqual({ created: 1, evidenceUpdated: 2, broken: 3, recovered: 4, cardinalitiesInferred: 5, skippedWidgets: 6 });
  });

  it('reads the widgets linked to a metric', async () => {
    const { service, requests } = setup({
      body: [{ dashboard_id: 1, dashboard_name: 'Sales', widget_id: 2, widget_name: 'Revenue by month' }]
    });

    expect(await service.usage(5)).toEqual([
      { dashboardId: 1, dashboardName: 'Sales', widgetId: 2, widgetName: 'Revenue by month' }
    ]);
    expect(requests[0]?.url).toBe('http://api.test/semantic/metrics/5/usage');
  });

  it('reads the ratios that use a metric', async () => {
    const { service, requests } = setup({ body: [{ ...REVENUE, id: 8, name: 'aov' }] });

    const ratios = await service.ratiosUsing(5);

    expect(ratios.map(metric => metric.name)).toEqual(['aov']);
    expect(requests[0]?.url).toBe('http://api.test/semantic/metrics/5/ratios');
  });

  it('parses a formula', async () => {
    const { service, requests } = setup({
      body: {
        measure: {
          class_name: 'binary',
          op: '-',
          left: { class_name: 'column', column: 'amount' },
          right: { class_name: 'number', value: 2 }
        }
      }
    });

    const measure = await service.parseMeasure('sales', 'orders', 'amount - 2');

    expect(requests[0]).toEqual({
      method: 'POST',
      url: 'http://api.test/semantic/measures/parse',
      body: { db_name: 'sales', tbl_name: 'orders', expression: 'amount - 2' }
    });
    expect(measure).toEqual({
      kind: 'binary',
      op: '-',
      left: { kind: 'column', column: 'amount' },
      right: { kind: 'number', value: 2 }
    });
  });

  it("passes on the server's reason when a formula is wrong", async () => {
    const message = 'unexpected end of formula at position 8';
    const { service } = setup({ status: 400, body: { code: 400, reason: 'bad_request', message } });

    await expect(service.parseMeasure('sales', 'orders', 'amount -')).rejects.toThrow(message);
  });

  it('fails when it does not recognise the parsed formula', async () => {
    const { service } = setup({ body: { measure: { class_name: 'function' } } });

    await expect(service.parseMeasure('sales', 'orders', 'abs(amount)')).rejects.toThrow(ApiError);
  });

  it('queries metrics, sending the fields the server has no default for', async () => {
    const { service, requests } = setup({ body: { headers: ['revenue', 'orders'], records: [[12.5, null]] } });

    const result = await service.query({ metricIds: [5, 6], timeRange: NOVEMBER });
    await service.query({ metricIds: [5] });

    expect(requests[0]).toEqual({
      method: 'POST',
      url: 'http://api.test/semantic/query',
      body: { metric_ids: [5, 6], dimensions: [], filters: [], time_range: { from: '2026-11-01', to: '2026-12-01' } }
    });
    expect(requests[1]?.body).toEqual({ metric_ids: [5], dimensions: [], filters: [] });
    expect(result).toEqual({ headers: ['revenue', 'orders'], records: [[12.5, null]] });
  });

  it('previews a definition that is not saved', async () => {
    const field = { class_name: 'table_field', db_name: 'sales', tbl_name: 'orders', field_name: 'created_at', field_type: 'DateTime' };
    const { service, requests } = setup({ body: { headers: ['created_at_month', 'preview'], records: [['2026-Nov', 3]] } });

    const result = await service.preview({
      definition: DEFINITION,
      dimensions: [{ field, timeGrain: 'month' }, { field }],
      timeRange: NOVEMBER
    });
    await service.preview({ definition: DEFINITION });

    expect(requests[0]).toEqual({
      method: 'POST',
      url: 'http://api.test/semantic/preview',
      body: {
        definition: DEFINITION_JSON,
        dimensions: [{ field, time_grain: 'month' }, { field }],
        time_range: { from: '2026-11-01', to: '2026-12-01' }
      }
    });
    expect(requests[1]?.body).toEqual({ definition: DEFINITION_JSON });
    expect(result.records).toEqual([['2026-Nov', 3]]);
  });

  it('passes the abort signal to every read', async () => {
    const { service } = setup({ body: {} });
    const signal = AbortSignal.abort();

    const reads = [
      service.list({ from: 0, size: 1 }, signal),
      service.get(5, signal),
      service.usage(5, signal),
      service.ratiosUsing(5, signal),
      service.parseMeasure('sales', 'orders', 'amount', signal),
      service.query({ metricIds: [5] }, signal),
      service.preview({ definition: DEFINITION }, signal)
    ];

    const outcomes = await Promise.allSettled(reads);
    expect(outcomes.map(outcome => outcome.status === 'rejected' && (outcome.reason as Error).name)).toEqual(
      reads.map(() => 'AbortError')
    );
  });
});
