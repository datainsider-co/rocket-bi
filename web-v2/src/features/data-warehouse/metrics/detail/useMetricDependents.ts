import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SemanticService } from '@/core/semantic/SemanticService';
import { metricRatiosQueryOptions, metricUsageQueryOptions } from '../metricsQueries';
import type { MetricDependents } from './metricDetail.types';

/** Asks the server again whatever is cached. */
const FRESH = { staleTime: 0, refetchOnMount: 'always' } as const;

/**
 * The widgets and ratios that use a metric. With `fresh`, as the server sees it now: nothing read before counts until
 * `isFetching` is false and there is no `error`.
 */
export function useMetricDependents(id: number, { fresh = false }: { fresh?: boolean } = {}): MetricDependents {
  const service = useDi(SemanticService);
  const options = fresh ? FRESH : {};
  const usage = useQuery({ ...metricUsageQueryOptions(service, id), ...options });
  const ratios = useQuery({ ...metricRatiosQueryOptions(service, id), ...options });
  return {
    usages: usage.data,
    ratios: ratios.data,
    error: usage.error ?? ratios.error,
    // A fetch paused while offline has not answered either.
    isFetching: usage.fetchStatus !== 'idle' || ratios.fetchStatus !== 'idle',
    onReload: () => {
      void usage.refetch();
      void ratios.refetch();
    }
  };
}
