import { Link } from 'react-router';
import { metricPath } from '../../warehouse.utils';
import type { MetricNames } from './metricDetail.types';

/** A part of a ratio, linked to its page. One that no longer exists shows as `#<id>`. */
export function MetricLinkView({ id, metricNames }: { id: number; metricNames: MetricNames }) {
  const name = metricNames.get(id);
  return name === undefined ? <span>#{id}</span> : <Link to={metricPath(id)}>{name}</Link>;
}
