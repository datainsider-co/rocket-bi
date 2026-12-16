import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SemanticService } from '@/core/semantic/SemanticService';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { metricKeys } from '../metricsQueries';
import type { MetricSave } from './metricFormSave.utils';

interface SaveMetricHandlers {
  readonly onSaved: (id: number) => void;
  /** With the server's message. */
  readonly onRefused: (message: string) => void;
}

/** Creates or updates a metric. `saving` stays true after a success, until the page is left: a second click would save again. */
export function useSaveMetric({ onSaved, onRefused }: SaveMetricHandlers) {
  const service = useDi(SemanticService);
  const queryClient = useQueryClient();
  const { mutate, isPending, isSuccess } = useMutation({
    mutationFn: async (save: MetricSave) => {
      if (save.kind === 'create') return (await service.create(save.input)).id;
      if (Object.keys(save.changes).length > 0) await service.update(save.id, save.changes);
      return save.id;
    },
    onSuccess: id => {
      // Only marked as old: the page about to open reloads what it shows, while refetching now would also run the
      // preview's queries of this page again.
      void queryClient.invalidateQueries({ queryKey: metricKeys.all, refetchType: 'none' });
      onSaved(id);
    },
    onError: error => onRefused(toErrorMessage(error))
  });
  return { save: mutate, saving: isPending || isSuccess };
}
