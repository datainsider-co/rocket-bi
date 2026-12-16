import { useParams } from 'react-router';
import { NotFoundPage } from '@/app/error/NotFoundPage';
import { metricIdFromParam } from '../../warehouse.utils';
import { MetricDetail } from './MetricDetail';

/** `/data-warehouse/metrics/:id`. Another metric starts over: the route stays mounted when only its id changes. */
export function MetricDetailPage() {
  const id = metricIdFromParam(useParams().id);
  return id === undefined ? <NotFoundPage /> : <MetricDetail key={id} id={id} />;
}
