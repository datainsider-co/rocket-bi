import { MetricRowValue } from './MetricRowValue';
import { MetricsListView } from './MetricsListView';
import { useMetricsList } from './useMetricsList';

/** `/data-warehouse/metrics`: the organization's metrics. */
export function MetricsPage() {
  const list = useMetricsList();
  return <MetricsListView {...list} renderValue={metric => <MetricRowValue metric={metric} components={list.components} />} />;
}
