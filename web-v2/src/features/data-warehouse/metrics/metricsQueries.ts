import { queryOptions } from '@tanstack/react-query';
import type { JsonObject } from '@/core/json/json';
import type { Metric } from '@/core/semantic/Metric';
import { definitionToJson, type MetricDefinition } from '@/core/semantic/MetricDefinition';
import type { MetricListParams, MetricPage, SemanticService, TimeRange } from '@/core/semantic/SemanticService';

/**
 * Query keys of the Metrics pages. Creating, editing, certifying or scanning can change any of them (a ratio follows
 * its components), so mutations invalidate `all`.
 */
export const metricKeys = {
  all: ['semantic'] as const,
  list: (params: MetricListParams) => ['semantic', 'list', params] as const,
  detail: (id: number) => ['semantic', 'detail', id] as const,
  usage: (id: number) => ['semantic', 'usage', id] as const,
  ratios: (id: number) => ['semantic', 'ratios', id] as const,
  value: (id: number, range: TimeRange | undefined) => ['semantic', 'value', id, range] as const,
  preview: (definitionJson: JsonObject, range: TimeRange | undefined) => ['semantic', 'preview', definitionJson, range] as const
};

/**
 * Values are full scans of the warehouse over past periods, which rarely change. Those the server refuses (a 4xx) are
 * not retried: the app's query client already sees to it (`shouldRetryQuery`).
 */
const VALUE_STALE_MS = 5 * 60_000;

/** A page of metrics. The previous one stays on screen while the next page or a search loads, not under another status. */
export function metricListQueryOptions(service: SemanticService, params: MetricListParams) {
  return queryOptions({
    queryKey: metricKeys.list(params),
    queryFn: ({ signal }) => service.list(params, signal),
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[2].status === params.status ? previous : undefined)
  });
}

const ALL_METRICS: MetricListParams = { from: 0, size: 1000, sort: 'name' };

function simpleMetricsOf(page: MetricPage): Metric[] {
  return page.data.filter(metric => metric.definition?.kind === 'simple');
}

/**
 * Every simple metric by name, whatever its status: what a ratio picks its parts from, and where their names come from.
 * The server lists 1000 metrics at most, so a larger catalog is cut there.
 */
export function allMetricsQueryOptions(service: SemanticService) {
  return queryOptions({
    queryKey: metricKeys.list(ALL_METRICS),
    queryFn: ({ signal }) => service.list(ALL_METRICS, signal),
    select: simpleMetricsOf
  });
}

/** A metric with its versions. */
export function metricDetailQueryOptions(service: SemanticService, id: number) {
  return queryOptions({
    queryKey: metricKeys.detail(id),
    queryFn: ({ signal }) => service.get(id, signal)
  });
}

/** The widgets linked to a metric, not those that compute the same formula (`Metric.evidence`). */
export function metricUsageQueryOptions(service: SemanticService, id: number) {
  return queryOptions({
    queryKey: metricKeys.usage(id),
    queryFn: ({ signal }) => service.usage(id, signal)
  });
}

/** The ratios a metric is the numerator or the denominator of. */
export function metricRatiosQueryOptions(service: SemanticService, id: number) {
  return queryOptions({
    queryKey: metricKeys.ratios(id),
    queryFn: ({ signal }) => service.ratiosUsing(id, signal)
  });
}

/**
 * What a saved metric is worth over `range`, or over all its data without one: a single row of a single value. The
 * server refuses a range for a metric without a time field.
 */
export function metricValueQueryOptions(service: SemanticService, id: number, range?: TimeRange) {
  return queryOptions({
    queryKey: metricKeys.value(id, range),
    queryFn: ({ signal }) => service.query({ metricIds: [id], timeRange: range }, signal),
    staleTime: VALUE_STALE_MS
  });
}

export interface MetricPreview {
  definition: MetricDefinition;
  timeRange?: TimeRange;
}

/**
 * What a definition would give over `timeRange` without saving it: a single row of a single value. Only organization
 * admins may ask. For a series, ask once per period: the server's month grouping is mislabelled on MySQL and not by
 * calendar month on PostgreSQL.
 */
export function metricPreviewQueryOptions(service: SemanticService, { definition, timeRange }: MetricPreview) {
  return queryOptions({
    queryKey: metricKeys.preview(definitionToJson(definition), timeRange),
    queryFn: ({ signal }) => service.preview({ definition, timeRange }, signal),
    staleTime: VALUE_STALE_MS
  });
}
