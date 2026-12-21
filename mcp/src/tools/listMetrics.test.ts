import { describe, expect, it } from 'vitest';
import { FakeRocketBi, catalog } from '../testing/fakeRocketBi.ts';
import { listMetrics } from './listMetrics.ts';

const text = (r: { content: unknown[] }) => (r.content[0] as { text: string }).text;

describe('list_metrics', () => {
  it('matches a keyword through synonyms, case ignored, and keeps the catalog JSON', async () => {
    const result = await listMetrics(new FakeRocketBi({ 'GET /semantic/catalog': catalog }), { keyword: 'gmv' });

    expect(result.structuredContent).toEqual({ metrics: [catalog[0]] });
    expect(text(result)).toContain('doanh_thu — Doanh thu: Tổng tiền các đơn đã thanh toán');
  });

  it('lists every metric with its targets and tables in the text', async () => {
    const result = await listMetrics(new FakeRocketBi({ 'GET /semantic/catalog': catalog }), {});

    expect((result.structuredContent as { metrics: unknown[] }).metrics).toHaveLength(2);
    expect(text(result)).toContain('targets: 1000000 per month from 2026-01-01');
    expect(text(result)).toContain('table sales.customers: region (String)');
    expect(text(result)).toContain('luot_truy_cap — Lượt truy cập');
  });

  it('says how to see every metric when none matches', async () => {
    const result = await listMetrics(new FakeRocketBi({ 'GET /semantic/catalog': catalog }), { keyword: 'churn' });
    expect(text(result)).toContain('list_metrics without keyword');
  });
});
