import { Tag, Typography } from 'antd';
import { Link } from 'react-router';
import type { Metric } from '@/core/semantic/Metric';
import { metricPath } from '../../warehouse.utils';
import { metricTitle } from '../metrics.utils';

interface MetricNameCellProps {
  metric: Metric;
  /** Pending changes have no effect yet, and only admins can see them. */
  showPending: boolean;
}

/** The metric's name, a link so that it works with the keyboard and in a new tab, over the code others refer to. */
export function MetricNameCell({ metric, showPending }: MetricNameCellProps) {
  return (
    <div className="max-w-xs">
      <div className="flex flex-wrap items-center gap-2">
        {/* The row opens the metric too: without stopping, a click would open it twice, or here and in a new tab. */}
        <Link to={metricPath(metric.id)} className="break-words font-medium" onClick={event => event.stopPropagation()}>
          {metricTitle(metric)}
        </Link>
        {showPending && metric.pendingVersionId !== undefined && (
          <Tag color="processing" className="!m-0">
            Pending changes
          </Tag>
        )}
      </div>
      <Typography.Text type="secondary" className="break-all text-xs">
        {metric.name}
      </Typography.Text>
    </div>
  );
}
