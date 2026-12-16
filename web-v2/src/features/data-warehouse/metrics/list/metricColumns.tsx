import type { ReactNode } from 'react';
import type { TableColumnsType } from 'antd';
import type { Metric } from '@/core/semantic/Metric';
import { MetricDefinitionCell } from './MetricDefinitionCell';
import { MetricNameCell } from './MetricNameCell';
import { sameFormulaText } from '../metrics.utils';
import type { MetricComponents } from './useMetricComponents';

/** What a metric is, how many widgets compute the same thing by themselves, and what it was worth last month. */
export function metricColumns(
  components: MetricComponents,
  renderValue: (metric: Metric) => ReactNode,
  showPending: boolean
): TableColumnsType<Metric> {
  return [
    { key: 'name', title: 'Name', render: (_, metric) => <MetricNameCell metric={metric} showPending={showPending} /> },
    { key: 'definition', title: 'Definition', render: (_, metric) => <MetricDefinitionCell metric={metric} components={components} /> },
    { key: 'widgets', title: 'Widgets', className: 'whitespace-nowrap', render: (_, metric) => sameFormulaText(metric.evidence) },
    { key: 'value', title: 'Last full month', align: 'right', render: (_, metric) => renderValue(metric) }
  ];
}
