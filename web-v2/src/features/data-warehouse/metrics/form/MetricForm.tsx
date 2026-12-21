import type { MetricDetail } from '@/core/semantic/Metric';
import { MetricFormView } from './MetricFormView';
import { useMetricForm } from './useMetricForm';

/** The form of a new metric, or of `original`. Mount it per metric: it starts from the first one it is given. */
export function MetricForm({ original }: { original?: MetricDetail }) {
  return <MetricFormView form={useMetricForm(original)} />;
}
