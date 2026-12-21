import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { createQueryClient } from '@/app/queryClient';
import type { MetricListParams, MetricPage, SemanticService } from '@/core/semantic/SemanticService';
import { ApiError } from '@/shared/http/ApiError';
import {
  allMetricsQueryOptions,
  metricDetailQueryOptions,
  metricKeys,
  metricListQueryOptions,
  metricPreviewQueryOptions,
  metricRatiosQueryOptions,
  metricUsageQueryOptions,
  metricValueQueryOptions
} from './metricsQueries';
import { aMetric, fakeSemanticService } from './testing';

const NOVEMBER = { from: '2026-11-01', to: '2026-12-01' };
const DEFINITION = { kind: 'ratio', numeratorId: 3, denominatorId: 4 } as const;
const DRAFTS: MetricListParams = { status: 'draft', sort: 'widget_count', from: 0, size: 20 };

const anySignal = expect.any(AbortSignal);

describe('metric queries', () => {
  it('ask the service, with the signal that cancels the request', async () => {
    const service = fakeSemanticService();
    const client = new QueryClient();

    await client.fetchQuery(metricListQueryOptions(service, DRAFTS));
    await client.fetchQuery(metricDetailQueryOptions(service, 7));
    await client.fetchQuery(metricUsageQueryOptions(service, 7));
    await client.fetchQuery(metricRatiosQueryOptions(service, 7));
    await client.fetchQuery(metricValueQueryOptions(service, 7, NOVEMBER));
    await client.fetchQuery(metricPreviewQueryOptions(service, { definition: DEFINITION, timeRange: NOVEMBER }));

    expect(service.list).toHaveBeenCalledWith(DRAFTS, anySignal);
    expect(service.get).toHaveBeenCalledWith(7, anySignal);
    expect(service.usage).toHaveBeenCalledWith(7, anySignal);
    expect(service.ratiosUsing).toHaveBeenCalledWith(7, anySignal);
    expect(service.query).toHaveBeenCalledWith({ metricIds: [7], timeRange: NOVEMBER }, anySignal);
    expect(service.preview).toHaveBeenCalledWith({ definition: DEFINITION, timeRange: NOVEMBER }, anySignal);
  });

  it('are all refreshed by invalidating `metricKeys.all`', async () => {
    const service = fakeSemanticService();
    const client = new QueryClient();
    await Promise.all([
      client.fetchQuery(metricListQueryOptions(service, DRAFTS)),
      client.fetchQuery(allMetricsQueryOptions(service)),
      client.fetchQuery(metricDetailQueryOptions(service, 7)),
      client.fetchQuery(metricUsageQueryOptions(service, 7)),
      client.fetchQuery(metricRatiosQueryOptions(service, 7)),
      client.fetchQuery(metricValueQueryOptions(service, 7, NOVEMBER)),
      client.fetchQuery(metricPreviewQueryOptions(service, { definition: DEFINITION }))
    ]);

    await client.invalidateQueries({ queryKey: metricKeys.all });

    const queries = client.getQueryCache().getAll();
    expect(queries).toHaveLength(7);
    expect(queries.every(query => query.state.isInvalidated)).toBe(true);
  });

  it('are asked once when the server refuses a value or a preview (4xx)', async () => {
    const refuse = async () => {
      throw new ApiError('column not found', 400, 'bad_request');
    };
    const service = fakeSemanticService({
      query: vi.fn<SemanticService['query']>(refuse),
      preview: vi.fn<SemanticService['preview']>(refuse)
    });
    // Observers, as `fetchQuery` never retries.
    const client = createQueryClient();
    const stops = [
      new QueryObserver(client, metricValueQueryOptions(service, 7, NOVEMBER)).subscribe(() => {}),
      new QueryObserver(client, metricPreviewQueryOptions(service, { definition: DEFINITION })).subscribe(() => {})
    ];

    await vi.waitFor(() => expect(client.getQueryCache().getAll().map(query => query.state.status)).toEqual(['error', 'error']));

    expect(service.query).toHaveBeenCalledOnce();
    expect(service.preview).toHaveBeenCalledOnce();
    stops.forEach(stop => stop());
  });
});

describe('metricListQueryOptions', () => {
  async function shownWhileLoading(next: MetricListParams) {
    const page: MetricPage = { total: 30, data: [aMetric()] };
    const list = vi.fn<SemanticService['list']>().mockResolvedValueOnce(page).mockReturnValue(new Promise(() => {}));
    const service = fakeSemanticService({ list });
    const observer = new QueryObserver(new QueryClient(), metricListQueryOptions(service, DRAFTS));
    const unsubscribe = observer.subscribe(() => {});
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe(page));

    observer.setOptions(metricListQueryOptions(service, next));

    const { data } = observer.getCurrentResult();
    unsubscribe();
    return data === page;
  }

  it('keeps the rows on screen while the next page or a search loads', async () => {
    expect(await shownWhileLoading({ ...DRAFTS, from: 20 })).toBe(true);
    expect(await shownWhileLoading({ ...DRAFTS, keyword: 'rev' })).toBe(true);
  });

  it('does not show the rows of one status under another', async () => {
    expect(await shownWhileLoading({ ...DRAFTS, status: 'certified' })).toBe(false);
  });
});

describe('allMetricsQueryOptions', () => {
  it('gives up to 1000 simple metrics, sorted by name', async () => {
    const simple = aMetric({ id: 1 });
    const ratio = aMetric({ id: 2, definition: { class_name: 'ratio', numerator_id: 1, denominator_id: 3 } });
    const unreadable = aMetric({ id: 3, definition: { class_name: 'cumulative' } });
    const service = fakeSemanticService({
      list: vi.fn<SemanticService['list']>(async () => ({ total: 3, data: [simple, ratio, unreadable] }))
    });
    const observer = new QueryObserver(new QueryClient(), allMetricsQueryOptions(service));
    const unsubscribe = observer.subscribe(() => {});

    await vi.waitFor(() => expect(observer.getCurrentResult().data).toEqual([simple]));

    expect(service.list).toHaveBeenCalledWith({ from: 0, size: 1000, sort: 'name' }, anySignal);
    unsubscribe();
  });
});

describe('metricPreviewQueryOptions', () => {
  it('caches each period of a definition apart', () => {
    const service = fakeSemanticService();
    const november = metricPreviewQueryOptions(service, { definition: DEFINITION, timeRange: NOVEMBER });
    const everything = metricPreviewQueryOptions(service, { definition: DEFINITION });

    expect(november.queryKey).not.toEqual(everything.queryKey);
  });
});
