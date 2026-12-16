import type { SemanticQueryResult } from '@/core/semantic/SemanticResults';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { metricValueOf } from '../metrics.utils';

/** What a metric is worth over one month, or why it has no value. */
export interface MonthValue {
  /** The month: `Nov 2026`. */
  readonly label: string;
  readonly isLoading: boolean;
  readonly value?: number;
  /** Set when there is no value and nothing is loading. */
  readonly reason?: string;
}

/** The parts of a TanStack query this reads. */
interface ValueQuery {
  readonly data?: SemanticQueryResult;
  readonly error: unknown;
}

/** `unavailable` is why the metric was not asked for (`valueUnavailableReason`); it wins over the query's state. */
export function monthValueOf(label: string, unavailable: string | undefined, { data, error }: ValueQuery): MonthValue {
  if (unavailable) return { label, isLoading: false, reason: unavailable };
  if (data) {
    const value = metricValueOf(data);
    return value === null ? { label, isLoading: false, reason: `No data in ${label}` } : { label, isLoading: false, value };
  }
  if (error) return { label, isLoading: false, reason: toErrorMessage(error) };
  return { label, isLoading: true };
}
