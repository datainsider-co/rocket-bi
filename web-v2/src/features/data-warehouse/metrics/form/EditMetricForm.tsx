import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SemanticService } from '@/core/semantic/SemanticService';
import { isApiError } from '@/shared/http/ApiError';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { ErrorState } from '@/shared/status/ErrorState';
import { Loading } from '@/shared/status/Loading';
import { metricKeys } from '../metricsQueries';
import { MetricForm } from './MetricForm';
import { MetricFormFrame } from './MetricFormFrame';

const NOT_FOUND = 'This metric does not exist. It may have been deleted.';

/**
 * Loads the metric, then opens the form on it. Asked anew each time, under a key of its own: an edit that starts from
 * an older copy (the one the detail page left in the cache) would be compared with a version that no longer is.
 */
export function EditMetricForm({ id }: { id: number }) {
  const service = useDi(SemanticService);
  const { data, error, refetch } = useQuery({
    queryKey: [...metricKeys.detail(id), 'edit'],
    queryFn: ({ signal }) => service.get(id, signal),
    gcTime: 0
  });

  // Once open the form stays, whatever becomes of a later request.
  if (data) return <MetricForm original={data} />;
  const isGone = isApiError(error) && error.status === 404;
  return (
    <MetricFormFrame isEditing>
      {error ? (
        <ErrorState message={isGone ? NOT_FOUND : toErrorMessage(error)} onRetry={isGone ? undefined : () => void refetch()} />
      ) : (
        <Loading />
      )}
    </MetricFormFrame>
  );
}
