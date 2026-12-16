import { toErrorMessage } from '@/shared/http/errorMessage';
import { EmptyData } from '@/shared/status/EmptyData';
import { ErrorState } from '@/shared/status/ErrorState';
import { Loading } from '@/shared/status/Loading';
import { DependentsView } from './DependentsView';
import type { MetricDependents } from './metricDetail.types';

/** What uses the metric. Widgets with the same formula are not among them: they compute it on their own. */
export function LinkedWidgetsView({ dependents }: { dependents: MetricDependents }) {
  const { usages, ratios, error, onReload } = dependents;
  if (!usages || !ratios) return error ? <ErrorState message={toErrorMessage(error)} onRetry={onReload} /> : <Loading />;
  return (
    <>
      {usages.length === 0 && <EmptyData>No widget is linked to this metric yet</EmptyData>}
      <DependentsView usages={usages} ratios={ratios} />
    </>
  );
}
