import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import type { MetricDefinition } from '@/core/semantic/MetricDefinition';
import { SemanticService } from '@/core/semantic/SemanticService';
import { allMetricsQueryOptions, metricPreviewQueryOptions, metricValueQueryOptions } from '../metricsQueries';
import { comparisonOf, periodValueOf, previewPeriodsOf, previewResultOf, type PreviewResult } from './metricPreview.utils';

interface PreviewResultOptions {
  /** The saved metric to compare with. */
  readonly runningMetricId?: number;
  readonly now: Date;
  /** False to only read what was answered before. */
  readonly enabled: boolean;
}

/** What `definition` gives, `undefined` until it is all there. The running value may still be loading then. */
export function usePreviewResult(
  definition: MetricDefinition | undefined,
  { runningMetricId, now, enabled }: PreviewResultOptions
): PreviewResult | undefined {
  const service = useDi(SemanticService);
  const isRatio = definition?.kind === 'ratio';
  // When the components can't be read the ratio is asked for all the same, as if they all had a time field.
  const components = useQuery({ ...allMetricsQueryOptions(service), enabled: enabled && isRatio });
  const byId = useMemo(() => new Map(components.data?.map(metric => [metric.id, metric])), [components.data]);
  const asked = isRatio && components.isPending ? undefined : definition;

  const periods = asked ? previewPeriodsOf(asked, byId, now) : [];
  const result = useQueries({
    queries: asked
      ? periods.map(({ range }) => ({ ...metricPreviewQueryOptions(service, { definition: asked, timeRange: range }), enabled }))
      : [],
    combine: queries => previewResultOf(periods, queries)
  });

  const headline = periods.at(-1);
  const isComparing = runningMetricId !== undefined && headline !== undefined;
  const running = useQuery({
    ...metricValueQueryOptions(service, runningMetricId ?? 0, headline?.range),
    enabled: enabled && isComparing
  });

  if (result?.kind !== 'values' || !isComparing) return result;
  return { ...result, comparison: comparisonOf(periodValueOf(headline, running), result.headline) };
}
