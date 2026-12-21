import { Typography } from 'antd';
import { Link } from 'react-router';
import type { Metric } from '@/core/semantic/Metric';
import type { MetricUsage } from '@/core/semantic/SemanticResults';
import { dashboardPath } from '@/shared/routing/idParam';
import { metricPath } from '../../warehouse.utils';
import { metricTitle } from '../metrics.utils';
import { usageByDashboard } from './metricDetail.utils';

interface DependentsViewProps {
  usages: readonly MetricUsage[];
  ratios: readonly Metric[];
}

/** The widgets linked to a metric under their dashboards, then the ratios it is a part of. Nothing for neither. */
export function DependentsView({ usages, ratios }: DependentsViewProps) {
  return (
    <div className="flex flex-col gap-3">
      {usageByDashboard(usages).map(dashboard => (
        <div key={dashboard.id}>
          <Link to={dashboardPath(dashboard.id, dashboard.name)}>{dashboard.name}</Link>
          <ul className="my-1 pl-5">
            {dashboard.widgets.map(widget => (
              <li key={widget.id}>{widget.name}</li>
            ))}
          </ul>
        </div>
      ))}
      {ratios.length > 0 && (
        <div>
          <Typography.Text strong>Ratio metrics using this metric</Typography.Text>
          <ul className="my-1 pl-5">
            {ratios.map(ratio => (
              <li key={ratio.id}>
                <Link to={metricPath(ratio.id)}>{metricTitle(ratio)}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
