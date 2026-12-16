import { aMetricDetail } from '../testing';
import { formValuesOf, type MetricFormValues } from './metricForm.utils';

/** Test-only: the form opened on `metricJson` (`SUM(amount)` of `sales.orders` by `created_at`), then changed. */
export function aForm(changes: Partial<MetricFormValues> = {}): MetricFormValues {
  return { ...formValuesOf(aMetricDetail()), ...changes };
}
