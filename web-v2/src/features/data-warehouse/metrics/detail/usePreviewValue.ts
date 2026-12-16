import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import type { MetricDefinition } from '@/core/semantic/MetricDefinition';
import { SemanticService } from '@/core/semantic/SemanticService';
import { lastFullMonth } from '../metrics.utils';
import { metricPreviewQueryOptions } from '../metricsQueries';
import { monthValueOf, type MonthValue } from '../value/monthValue.utils';

const NOT_ASKED = { data: undefined, error: null };

/**
 * What a definition that is not in effect would be worth over the last full month. Only admins may ask: pass no
 * definition for anyone else, and nothing is sent. `unavailable` is why it can't be queried; it isn't then either.
 */
export function usePreviewValue(
  definition: MetricDefinition | undefined,
  unavailable: string | undefined,
  now: () => Date = () => new Date()
): MonthValue {
  const service = useDi(SemanticService);
  const [{ label, ...timeRange }] = useState(() => lastFullMonth(now()));
  const asked = definition && !unavailable ? [definition] : [];
  const [query = NOT_ASKED] = useQueries({
    queries: asked.map(item => metricPreviewQueryOptions(service, { definition: item, timeRange }))
  });
  return monthValueOf(label, unavailable, query);
}
