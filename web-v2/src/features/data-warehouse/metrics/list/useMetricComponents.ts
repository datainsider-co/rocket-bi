import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import type { Metric } from '@/core/semantic/Metric';
import { SemanticService } from '@/core/semantic/SemanticService';
import { allMetricsQueryOptions } from '../metricsQueries';
import { metricTitle } from '../metrics.utils';

/** The metrics the ratios of a page are made of. */
export interface MetricComponents {
  readonly byId: ReadonlyMap<number, Metric>;
  readonly names: ReadonlyMap<number, string>;
  /** False while they load. Once true they may still be missing: the server then says what is wrong with a ratio. */
  readonly isReady: boolean;
}

/** Loads every simple metric, only when there is a ratio to explain. */
export function useMetricComponents(metrics: readonly Metric[]): MetricComponents {
  const service = useDi(SemanticService);
  const hasRatio = metrics.some(metric => metric.definition?.kind === 'ratio');
  const { data, isPending } = useQuery({ ...allMetricsQueryOptions(service), enabled: hasRatio });

  return useMemo(
    () => ({
      byId: new Map(data?.map(metric => [metric.id, metric])),
      names: new Map(data?.map(metric => [metric.id, metricTitle(metric)])),
      isReady: !isPending
    }),
    [data, isPending]
  );
}
