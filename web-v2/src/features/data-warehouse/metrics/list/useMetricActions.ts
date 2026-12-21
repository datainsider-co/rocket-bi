import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SemanticService } from '@/core/semantic/SemanticService';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { countLabel } from '@/shared/listing/listing.utils';
import { useToast } from '@/shared/toast/useToast';
import { metricKeys } from '../metricsQueries';
import { scanSummary } from './metricsList.utils';

/** Certify and Rescan, for organization admins. Each says how it went and reloads what it may have changed. */
export function useMetricActions() {
  const service = useDi(SemanticService);
  const queryClient = useQueryClient();
  const toast = useToast();
  const reload = () => void queryClient.invalidateQueries({ queryKey: metricKeys.all });
  const onError = (error: unknown) => toast.error(toErrorMessage(error));

  const certify = useMutation({
    mutationFn: (ids: readonly number[]) => service.certify([...ids]),
    onSuccess: (_, ids) => {
      toast.success(`Certified ${countLabel(ids.length, 'metric', 'metrics')}`);
      reload();
    },
    onError
  });
  const scan = useMutation({
    mutationFn: () => service.scan(),
    onSuccess: report => {
      toast.success(scanSummary(report));
      reload();
    },
    onError
  });
  return { certify, scan, reload };
}
