import type { ReactNode } from 'react';
import { Tabs } from 'antd';
import { METRIC_STATUSES, type Metric, type MetricStatus } from '@/core/semantic/Metric';
import { MetricsBodyView } from './MetricsBodyView';
import { MetricsHeader } from './MetricsHeader';
import { tabLabel } from './metricsList.utils';
import type { MetricsList } from './useMetricsList';

export interface MetricsListViewProps extends MetricsList {
  /** A row's value, which each row loads by itself. */
  renderValue: (metric: Metric) => ReactNode;
}

/** `''` is no tab: antd would select the first one by itself if it were `undefined`. */
const NO_TAB = '';

/** Search and the admin's actions in the header, a tab per status, then its metrics. */
export function MetricsListView({ tabs, search, admin, ...body }: MetricsListViewProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <MetricsHeader search={search} admin={admin} />
      <Tabs
        className="shrink-0"
        activeKey={tabs.active ?? NO_TAB}
        onChange={key => tabs.onChange(key as MetricStatus)}
        items={METRIC_STATUSES.map(status => ({ key: status, label: tabLabel(status, tabs.counts[status]) }))}
      />
      <MetricsBodyView {...body} selection={admin?.selection} />
    </div>
  );
}
