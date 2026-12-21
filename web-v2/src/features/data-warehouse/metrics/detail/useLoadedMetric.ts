import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import type { Metric, MetricDetail } from '@/core/semantic/Metric';
import { SemanticService } from '@/core/semantic/SemanticService';
import { isNotFoundError } from '@/features/dashboard/detail/dashboardDetail.utils';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { allMetricsQueryOptions, metricDetailQueryOptions } from '../metricsQueries';
import { hasRatio } from './metricDetail.utils';

export type LoadedMetric =
  | { readonly status: 'loading' }
  | { readonly status: 'missing' }
  | { readonly status: 'failed'; readonly message: string; readonly onRetry: () => void }
  | { readonly status: 'ready'; readonly detail: MetricDetail; readonly metricsById: ReadonlyMap<number, Metric> };

/**
 * A metric and, when it is or was a ratio, the metrics it can divide. Those are only waited for: without them the
 * ratio's parts show as ids. What is on screen stays there when a refresh fails, unless the metric is gone.
 */
export function useLoadedMetric(id: number): LoadedMetric {
  const service = useDi(SemanticService);
  const { data: detail, error, refetch } = useQuery(metricDetailQueryOptions(service, id));
  const metrics = useQuery({ ...allMetricsQueryOptions(service), enabled: detail !== undefined && hasRatio(detail) });

  if (isNotFoundError(error)) return { status: 'missing' };
  if (!detail) return error ? { status: 'failed', message: toErrorMessage(error), onRetry: () => void refetch() } : { status: 'loading' };
  if (metrics.isLoading) return { status: 'loading' };
  return { status: 'ready', detail, metricsById: new Map(metrics.data?.map(metric => [metric.id, metric])) };
}
