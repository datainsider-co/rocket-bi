import type { Metric } from '@/core/semantic/Metric';
import { valueUnavailableReason } from '../metrics.utils';
import { MonthValueView } from '../value/MonthValueView';
import { useMonthValue } from '../value/useMonthValue';
import type { MetricComponents } from './useMetricComponents';

interface MetricRowValueProps {
  metric: Metric;
  components: MetricComponents;
}

/** A row's value over the last full month. Each row loads its own, so a failing metric only affects its row. */
export function MetricRowValue({ metric, components }: MetricRowValueProps) {
  const month = useMonthValue(metric.id, {
    unavailable: valueUnavailableReason(metric, components.byId),
    ready: metric.definition?.kind !== 'ratio' || components.isReady
  });
  return <MonthValueView month={month} format={metric.format} />;
}
