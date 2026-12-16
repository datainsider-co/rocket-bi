import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SemanticService } from '@/core/semantic/SemanticService';
import { PageHeader } from '@/shared/layout/PageHeader';
import { getWarehouseSection, WarehouseSection } from '../../warehouse.utils';
import { metricDetailQueryOptions } from '../metricsQueries';

const SECTION = getWarehouseSection(WarehouseSection.Metrics);

/** One metric: its definition, its value and where it is used. */
export function MetricDetail({ id }: { id: number }) {
  const { data } = useQuery(metricDetailQueryOptions(useDi(SemanticService), id));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader icon={SECTION.icon} title={data?.metric.displayName ?? 'Metric'} />
    </div>
  );
}
