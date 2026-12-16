import { ErrorState } from '@/shared/status/ErrorState';
import { Loading } from '@/shared/status/Loading';
import { MetricDetailContent } from './MetricDetailContent';
import { MetricNotFoundView } from './MetricNotFoundView';
import { useLoadedMetric } from './useLoadedMetric';

/** One metric: its definition, its value and where it is used. */
export function MetricDetail({ id }: { id: number }) {
  const loaded = useLoadedMetric(id);
  switch (loaded.status) {
    case 'loading':
      return <Loading />;
    case 'missing':
      return <MetricNotFoundView />;
    case 'failed':
      return <ErrorState message={loaded.message} onRetry={loaded.onRetry} />;
    case 'ready':
      return <MetricDetailContent detail={loaded.detail} metricsById={loaded.metricsById} />;
  }
}
