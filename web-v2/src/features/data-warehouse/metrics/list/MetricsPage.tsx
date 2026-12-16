import { PageHeader } from '@/shared/layout/PageHeader';
import { getWarehouseSection, WarehouseSection } from '../../warehouse.utils';

const SECTION = getWarehouseSection(WarehouseSection.Metrics);

/** `/data-warehouse/metrics`: the organization's metrics. */
export function MetricsPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader icon={SECTION.icon} title={SECTION.title} />
    </div>
  );
}
