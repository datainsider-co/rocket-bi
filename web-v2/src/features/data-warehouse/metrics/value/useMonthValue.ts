import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SemanticService } from '@/core/semantic/SemanticService';
import { lastFullMonth } from '../metrics.utils';
import { metricValueQueryOptions } from '../metricsQueries';
import { monthValueOf, type MonthValue } from './monthValue.utils';

interface MonthValueOptions {
  /** Why the metric can't be queried (`valueUnavailableReason`): it is then not asked for. */
  readonly unavailable?: string;
  /** False while what `unavailable` depends on (a ratio's components) is loading. */
  readonly ready?: boolean;
  readonly now?: () => Date;
}

/** What a saved metric, as it runs now, is worth over the last full month. */
export function useMonthValue(id: number, { unavailable, ready = true, now = () => new Date() }: MonthValueOptions = {}): MonthValue {
  const service = useDi(SemanticService);
  const [{ label, ...range }] = useState(() => lastFullMonth(now()));
  const query = useQuery({ ...metricValueQueryOptions(service, id, range), enabled: ready && !unavailable });
  return monthValueOf(label, unavailable, query);
}
