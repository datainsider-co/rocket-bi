import { Result } from 'antd';
import { Link } from 'react-router';
import { METRICS_PATH } from '../../warehouse.utils';

/** For a metric the server does not know: deleted, or a link that was never right. */
export function MetricNotFoundView() {
  return (
    <Result
      className="m-auto"
      status="warning"
      title="Metric not found"
      subTitle="It may have been deleted."
      extra={<Link to={METRICS_PATH}>Back to all metrics</Link>}
    />
  );
}
