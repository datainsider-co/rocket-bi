import type { Metric, MetricStatus } from '@/core/semantic/Metric';
import type { ScanReport } from '@/core/semantic/SemanticResults';
import type { MetricListParams } from '@/core/semantic/SemanticService';
import { countLabel } from '@/shared/listing/listing.utils';

/** Metrics per status, `undefined` while a count is unknown. */
export type MetricCounts = Readonly<Record<MetricStatus, number | undefined>>;

const TAB_NAMES: Readonly<Record<MetricStatus, string>> = { draft: 'Draft', certified: 'Certified', broken: 'Broken' };

/** The tab the page opens on: the drafts when there are some to review. */
export function defaultTab(draftCount: number | undefined): MetricStatus {
  return draftCount ? 'draft' : 'certified';
}

/** `Draft 24`, or `Draft` while the count is unknown. */
export function tabLabel(status: MetricStatus, count: number | undefined): string {
  return count === undefined ? TAB_NAMES[status] : `${TAB_NAMES[status]} ${count}`;
}

/** The page of metrics a tab shows: the drafts most widgets compute first, the other tabs by name. */
export function metricListParams(
  tab: MetricStatus | undefined,
  { from, size, keyword }: Pick<MetricListParams, 'from' | 'size'> & { keyword?: string | undefined }
): MetricListParams {
  return { status: tab, keyword, from, size, sort: tab === 'draft' ? 'widget_count' : 'name' };
}

export type MetricsBody = 'loading' | 'error' | 'empty' | 'table';

/** The parts of a TanStack query this reads. */
interface PageQuery {
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly isPlaceholderData: boolean;
  readonly data?: { readonly total: number } | undefined;
}

/** What the page shows below the tabs. Nothing is said to be empty from the answer to a previous search. */
export function metricsBody({ isPending, isError, isPlaceholderData, data }: PageQuery): MetricsBody {
  if (isPending) return 'loading';
  if (isError) return 'error';
  if (data?.total === 0) return isPlaceholderData ? 'loading' : 'empty';
  return 'table';
}

/** A draft, or a certified metric with a pending version. A broken one has to be fixed first. */
export function isCertifiable(metric: Metric): boolean {
  return metric.status === 'draft' || (metric.status === 'certified' && metric.pendingVersionId !== undefined);
}

export function certifiableIds(metrics: readonly Metric[]): number[] {
  return metrics.filter(isCertifiable).map(metric => metric.id);
}

export function scanSummary({ created, evidenceUpdated, broken, recovered }: ScanReport): string {
  return `Created ${countLabel(created, 'draft', 'drafts')}, updated ${evidenceUpdated}, ${broken} broken, ${recovered} recovered`;
}

const EMPTY_TEXTS: Readonly<Record<MetricStatus, string>> = {
  draft: 'No metrics waiting for review',
  certified: 'No certified metrics',
  broken: 'No broken metrics'
};

interface EmptyMetrics {
  readonly tab: MetricStatus;
  readonly keyword: string;
  readonly counts: MetricCounts;
  readonly isAdmin: boolean;
}

/** Why a tab shows no metric. */
export function emptyMetricsText({ tab, keyword, counts, isAdmin }: EmptyMetrics): string {
  if (keyword.trim() !== '') return 'No metrics found';
  if (Object.values(counts).some(count => count !== 0)) return EMPTY_TEXTS[tab];
  return isAdmin ? 'No metrics yet — run Rescan or create one' : 'No metrics yet';
}
