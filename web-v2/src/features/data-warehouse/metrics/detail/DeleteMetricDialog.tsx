import type { Metric } from '@/core/semantic/Metric';
import { DeleteMetricDialogView } from './DeleteMetricDialogView';
import { metricTitle } from './metricDetail.utils';
import { useDeleteMetric } from './useDeleteMetric';

interface DeleteMetricDialogProps {
  metric: Metric;
  onClose: () => void;
  onDeleted: () => void;
}

/** Mount it when Delete is picked: it then asks the server what uses the metric. */
export function DeleteMetricDialog({ metric, onClose, onDeleted }: DeleteMetricDialogProps) {
  const { dependents, ...removal } = useDeleteMetric(metric, onDeleted);
  return <DeleteMetricDialogView name={metricTitle(metric)} dependents={dependents} removal={removal} onClose={onClose} />;
}
