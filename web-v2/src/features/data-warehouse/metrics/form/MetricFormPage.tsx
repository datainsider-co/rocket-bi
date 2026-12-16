import { useParams } from 'react-router';
import { NotFoundPage } from '@/app/error/NotFoundPage';
import { PageHeader } from '@/shared/layout/PageHeader';
import { getWarehouseSection, metricIdFromParam, WarehouseSection } from '../../warehouse.utils';
import { AdminOnly } from '../AdminOnly';

const SECTION = getWarehouseSection(WarehouseSection.Metrics);

/** `/data-warehouse/metrics/new` (no `:id`) and `/data-warehouse/metrics/:id/edit`. */
export function MetricFormPage() {
  const { id: param } = useParams();
  const id = metricIdFromParam(param);
  if (param !== undefined && id === undefined) return <NotFoundPage />;

  return (
    <AdminOnly>
      <div className="flex min-h-0 flex-1 flex-col">
        <PageHeader icon={SECTION.icon} title={id === undefined ? 'New metric' : 'Edit metric'} />
      </div>
    </AdminOnly>
  );
}
