import { Table, Tag } from 'antd';
import { formatDateTime } from '@/shared/listing/listing.utils';
import { EmptyData } from '@/shared/status/EmptyData';
import { DefinitionTextView } from './DefinitionTextView';
import type { MetricNames } from './metricDetail.types';
import type { VersionRow } from './metricDetail.utils';

const STATE_TAGS = {
  running: { label: 'Running', color: 'success' },
  pending: { label: 'Pending', color: 'warning' }
} as const;

interface VersionHistoryViewProps {
  /** Newest first. */
  rows: readonly VersionRow[];
  metricNames: MetricNames;
}

/** Every definition that was certified or proposed. */
export function VersionHistoryView({ rows, metricNames }: VersionHistoryViewProps) {
  if (rows.length === 0) return <EmptyData>No versions yet: this metric has never been certified</EmptyData>;
  return (
    <Table
      size="small"
      pagination={false}
      rowKey={row => row.version.id}
      dataSource={rows}
      columns={[
        {
          key: 'definition',
          title: 'Definition',
          render: (_, { version }) => <DefinitionTextView definition={version.definition} metricNames={metricNames} />
        },
        {
          key: 'state',
          title: 'Status',
          render: (_, { state }) => state && <Tag color={STATE_TAGS[state].color}>{STATE_TAGS[state].label}</Tag>
        },
        { key: 'by', title: 'Created by', render: (_, { version }) => version.createdBy || '--' },
        { key: 'at', title: 'Created at', render: (_, { version }) => formatDateTime(version.createdAt) }
      ]}
    />
  );
}
