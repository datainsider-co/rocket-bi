import { pendingDefinitionOf, runningDefinitionOf, type Metric, type MetricDetail } from '@/core/semantic/Metric';
import { definitionUnavailableReason } from '../metrics.utils';
import { useIsOrgAdmin } from '../useIsOrgAdmin';
import { useMonthValue } from '../value/useMonthValue';
import type { MetricDetailState } from './metricDetail.types';
import { metricTitle, runningUnavailableReason } from './metricDetail.utils';
import { useDefinitionTable } from './useDefinitionTable';
import { useMetricDependents } from './useMetricDependents';
import { usePreviewValue } from './usePreviewValue';

/** What the page shows of a loaded metric: how it runs, what waits for approval (to admins) and who uses it. */
export function useMetricDetail(detail: MetricDetail, metricsById: ReadonlyMap<number, Metric>): MetricDetailState {
  const { metric } = detail;
  const isAdmin = useIsOrgAdmin();
  const showPending = isAdmin && metric.pendingVersionId !== undefined;
  const running = runningDefinitionOf(detail);
  const pending = showPending ? pendingDefinitionOf(detail) : undefined;

  const runningTable = useDefinitionTable(running);
  const pendingTable = useDefinitionTable(pending);
  const runningValue = useMonthValue(metric.id, { unavailable: runningUnavailableReason(detail, metricsById) });
  const pendingValue = usePreviewValue(pending, definitionUnavailableReason(pending, metricsById));
  const dependents = useMetricDependents(metric.id);

  return {
    detail,
    metricNames: new Map([...metricsById].map(([id, item]) => [id, metricTitle(item)])),
    isAdmin,
    running: { definition: running, table: runningTable, value: runningValue },
    pending: showPending ? { definition: pending, table: pendingTable, value: pendingValue } : undefined,
    dependents
  };
}
