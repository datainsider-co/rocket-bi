import { WarningFilled } from '@ant-design/icons';
import { Spin, Typography } from 'antd';
import type { Metric } from '@/core/semantic/Metric';
import { definitionSummary } from '../metrics.utils';
import type { MetricComponents } from './useMetricComponents';

interface MetricDefinitionCellProps {
  metric: Metric;
  components: MetricComponents;
}

/** How the metric is computed, and what is wrong with a broken one. */
export function MetricDefinitionCell({ metric, components }: MetricDefinitionCellProps) {
  const isWaitingForNames = metric.definition?.kind === 'ratio' && !components.isReady;
  return (
    <div className="max-w-md break-words">
      {isWaitingForNames ? <Spin size="small" aria-label="Loading definition" /> : definitionSummary(metric.definition, components.names)}
      {metric.status === 'broken' && (
        <div className="flex items-start gap-1.5">
          <WarningFilled className="mt-1 text-[var(--ant-color-error)]" />
          <Typography.Text type="danger">{metric.brokenReason || 'This metric is broken'}</Typography.Text>
        </div>
      )}
    </div>
  );
}
