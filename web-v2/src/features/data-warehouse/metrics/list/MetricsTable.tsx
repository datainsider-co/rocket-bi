import type { ReactNode } from 'react';
import { Table, type TableProps } from 'antd';
import type { Metric } from '@/core/semantic/Metric';
import { listingPagination } from '@/shared/listing/listing.utils';
import { metricColumns } from './metricColumns';
import { metricTitle } from '../metrics.utils';
import { isCertifiable } from './metricsList.utils';
import type { MetricComponents } from './useMetricComponents';
import type { MetricSelection } from './useMetricSelection';
import type { MetricsTableData, MetricsTableHandlers } from './useMetricsList';

export interface MetricsTableProps {
  table: MetricsTableData;
  handlers: MetricsTableHandlers;
  components: MetricComponents;
  /** For admins. Without it nothing can be picked, and no row tells of changes waiting for approval. */
  selection: MetricSelection | undefined;
  renderValue: (metric: Metric) => ReactNode;
}

/** Checkboxes for the metrics that can be certified; the others have none, and neither has a page without any. */
function rowSelectionOf(metrics: readonly Metric[], selection: MetricSelection | undefined): TableProps<Metric>['rowSelection'] {
  if (!selection || !metrics.some(isCertifiable)) return undefined;
  return {
    selectedRowKeys: [...selection.selectedIds],
    onChange: keys => selection.onChange(keys.map(Number)),
    // Disabled ones are left out by "Select all".
    getCheckboxProps: metric => ({ disabled: !isCertifiable(metric), 'aria-label': `Select ${metricTitle(metric)}` }),
    renderCell: (_checked, metric, _index, checkbox) => (isCertifiable(metric) ? checkbox : null),
    // Missing the checkbox by a few pixels must not open the metric.
    onCell: () => ({ onClick: event => event.stopPropagation() })
  };
}

/** Metrics paged and sorted on the server; a row opens its metric. */
export function MetricsTable({ table, handlers, components, selection, renderValue }: MetricsTableProps) {
  return (
    <Table<Metric>
      rowKey="id"
      columns={metricColumns(components, renderValue, selection !== undefined)}
      dataSource={[...table.metrics]}
      loading={table.isFetching}
      locale={{ emptyText: ' ' }}
      scroll={{ x: 'max-content' }}
      rowSelection={rowSelectionOf(table.metrics, selection)}
      onRow={metric => ({ onClick: () => handlers.onOpen(metric.id), className: 'cursor-pointer' })}
      pagination={{ ...listingPagination(table.page, table.pageSize, table.total), onChange: handlers.onPageChange }}
    />
  );
}
