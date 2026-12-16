import { useMutation, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { useDi } from '@/app/di/DiContext';
import type { Metric } from '@/core/semantic/Metric';
import { SemanticService } from '@/core/semantic/SemanticService';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { useToast } from '@/shared/toast/useToast';
import { metricKeys } from '../metricsQueries';
import { metricTitle } from './metricDetail.utils';

/** Certify a draft or its pending changes, or drop those after a confirmation. A refusal shows as the server words it. */
export function useCertifyActions(metric: Metric) {
  const service = useDi(SemanticService);
  const queryClient = useQueryClient();
  const toast = useToast();
  const { modal } = App.useApp();

  /** Everything may follow (ratios, counts, values), but the button only waits for the metric itself. */
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: metricKeys.all });
    return queryClient.refetchQueries({ queryKey: metricKeys.detail(metric.id) }, { cancelRefetch: false });
  };
  const onError = (error: unknown) => toast.error(toErrorMessage(error));

  const certify = useMutation({
    mutationFn: () => service.certify([metric.id]),
    onSuccess: () => {
      toast.success(`${metricTitle(metric)} is certified`);
      return refresh();
    },
    onError
  });
  const discard = useMutation({
    mutationFn: () => service.discardPending(metric.id),
    onSuccess: () => {
      toast.success('Pending changes discarded');
      return refresh();
    },
    onError
  });

  return {
    isCertifying: certify.isPending,
    isDiscarding: discard.isPending,
    onCertify: () => certify.mutate(),
    onDiscardPending: () => {
      void modal.confirm({
        title: 'Discard pending changes',
        content: `"${metricTitle(metric)}" keeps running as it does now. The changes waiting for approval are dropped.`,
        okText: 'Discard',
        okButtonProps: { danger: true },
        // The error shows as a toast; the confirm closes either way.
        onOk: () => discard.mutateAsync().catch(() => undefined)
      });
    }
  };
}
