import { Table } from 'antd';
import type { MetricTarget } from '@/core/semantic/Metric';
import { EmptyData } from '@/shared/status/EmptyData';
import { formatMetricValue } from '../metrics.utils';
import { grainLabel } from './metricDetail.utils';

interface TargetsViewProps {
  targets: readonly MetricTarget[];
  /** The metric's: targets are in the same unit. */
  format?: string;
}

/** The goals of the metric, read only. */
export function TargetsView({ targets, format }: TargetsViewProps) {
  if (targets.length === 0) return <EmptyData>No targets</EmptyData>;
  return (
    <Table
      size="small"
      pagination={false}
      dataSource={targets.map((target, key) => ({ ...target, key }))}
      columns={[
        { key: 'grain', title: 'Period', render: (_, target) => grainLabel(target.grain) },
        { key: 'value', title: 'Value', align: 'right', render: (_, target) => formatMetricValue(target.value, format) },
        { key: 'from', title: 'From', render: (_, target) => target.validFrom ?? '--' },
        { key: 'to', title: 'To', render: (_, target) => target.validTo ?? '--' }
      ]}
    />
  );
}
