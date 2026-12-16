import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import type { Metric } from '@/core/semantic/Metric';
import { SemanticService } from '@/core/semantic/SemanticService';
import { useToast } from '@/shared/toast/useToast';
import { metricKeys } from '../metricsQueries';
import { metricTitle } from './metricDetail.utils';
import { useMetricDependents } from './useMetricDependents';

/** Deleting a metric once its user has seen what uses it. `onDelete(true)` deletes it all the same. */
export function useDeleteMetric(metric: Metric, onDeleted: () => void) {
  const service = useDi(SemanticService);
  const queryClient = useQueryClient();
  const toast = useToast();
  const dependents = useMetricDependents(metric.id, { fresh: true });

  const removal = useMutation({
    mutationFn: (force: boolean) => service.remove(metric.id, force),
    onSuccess: () => {
      // Stale, not refetched: this page still shows the metric, and asking for it again would fail.
      void queryClient.invalidateQueries({ queryKey: metricKeys.all, refetchType: 'none' });
      toast.success(`${metricTitle(metric)} was deleted`);
      onDeleted();
    },
    // Most likely something started using it after the dialog opened.
    onError: dependents.onReload
  });

  return { dependents, isDeleting: removal.isPending, error: removal.error, onDelete: (force: boolean) => removal.mutate(force) };
}
