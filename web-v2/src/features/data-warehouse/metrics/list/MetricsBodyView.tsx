import { EmptyData } from '@/shared/status/EmptyData';
import { ErrorState } from '@/shared/status/ErrorState';
import { Loading } from '@/shared/status/Loading';
import { getWarehouseSection, WarehouseSection } from '../../warehouse.utils';
import { MetricsTable, type MetricsTableProps } from './MetricsTable';

const SECTION = getWarehouseSection(WarehouseSection.Metrics);

/** The table, or what stands in for it: loading, the error with Try Again, or why there is no metric. */
export function MetricsBodyView(props: MetricsTableProps) {
  const { table, handlers } = props;
  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-auto">
      {table.body === 'loading' && <Loading />}
      {table.body === 'error' && <ErrorState message={table.error} onRetry={handlers.onRetry} />}
      {table.body === 'empty' && (
        <EmptyData icon={<i className={`${SECTION.icon} text-5xl opacity-40`} aria-hidden />}>{table.emptyText}</EmptyData>
      )}
      {table.body === 'table' && <MetricsTable {...props} />}
    </div>
  );
}
