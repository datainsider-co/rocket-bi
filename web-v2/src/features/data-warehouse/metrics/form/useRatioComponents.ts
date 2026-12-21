import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import type { Metric } from '@/core/semantic/Metric';
import { SemanticService } from '@/core/semantic/SemanticService';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { allMetricsQueryOptions } from '../metricsQueries';

/** The metrics a ratio picks its parts from. */
export interface RatioComponents {
  /** Every simple metric, broken ones too; none until they are loaded. */
  readonly metrics?: readonly Metric[];
  readonly loading: boolean;
  readonly error?: string;
  readonly retry: () => void;
}

/** Loaded only for a ratio: the list is long. */
export function useRatioComponents(enabled: boolean): RatioComponents {
  const query = useQuery({ ...allMetricsQueryOptions(useDi(SemanticService)), enabled });
  return {
    metrics: query.data,
    loading: query.isLoading,
    error: query.isError ? toErrorMessage(query.error) : undefined,
    retry: () => void query.refetch()
  };
}
