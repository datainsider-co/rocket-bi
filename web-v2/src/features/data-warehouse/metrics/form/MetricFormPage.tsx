import { useParams } from 'react-router';
import { NotFoundPage } from '@/app/error/NotFoundPage';
import { metricIdFromParam } from '../../warehouse.utils';
import { AdminOnly } from '../AdminOnly';
import { EditMetricForm } from './EditMetricForm';
import { MetricForm } from './MetricForm';

/**
 * `/data-warehouse/metrics/new` (no `:id`) and `/data-warehouse/metrics/:id/edit`. The two routes share this component,
 * so the key is what starts the form over when the metric changes.
 */
export function MetricFormPage() {
  const { id: param } = useParams();
  const id = metricIdFromParam(param);
  if (param !== undefined && id === undefined) return <NotFoundPage />;

  return <AdminOnly>{id === undefined ? <MetricForm key="new" /> : <EditMetricForm key={id} id={id} />}</AdminOnly>;
}
