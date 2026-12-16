import { asArray, asRecord, type JsonObject } from '@/core/json/json';
import type { DatabaseSchema, TableSchema } from '@/core/schema/SchemaService';
import {
  runningDefinitionOf,
  type Direction,
  type Metric,
  type MetricDetail,
  type MetricEvidence,
  type MetricStatus,
  type MetricVersion
} from '@/core/semantic/Metric';
import type { MetricDefinition, SimpleDefinition } from '@/core/semantic/MetricDefinition';
import type { MetricUsage } from '@/core/semantic/SemanticResults';
import { countLabel } from '@/shared/listing/listing.utils';
import { describeFilter } from '../../schema/rls/rlsFilter.utils';
import { filterGroupsOfMetric } from '../metricFilters.utils';
import { definitionSummary, definitionUnavailableReason, parseFormat } from '../metrics.utils';

/** Shown where the server has nothing to say. */
const NOTHING = '--';

export const STATUS_TAGS: Readonly<Record<MetricStatus, { label: string; color: string }>> = {
  draft: { label: 'Draft', color: 'default' },
  certified: { label: 'Certified', color: 'success' },
  broken: { label: 'Broken', color: 'error' }
};

export function metricTitle(metric: Metric): string {
  return metric.displayName || metric.name;
}

const DIRECTION_LABELS: Readonly<Record<Direction, string>> = {
  up_is_good: 'Up is good',
  down_is_good: 'Down is good',
  neutral: 'Neutral'
};

export function directionLabel(direction: Direction): string {
  return DIRECTION_LABELS[direction];
}

export function formatLabel(format?: string): string {
  const parsed = parseFormat(format);
  switch (parsed.kind) {
    case 'currency':
      return `Currency (${parsed.code})`;
    case 'percent':
      return 'Percent';
    case 'number':
      return 'Number';
  }
}

const SOURCE_LABELS: ReadonlyMap<string, string> = new Map([
  ['manual', 'Created manually'],
  ['scan_widget', 'Scanned from widgets'],
  ['scan_measure', 'Scanned from measures']
]);

export function sourceLabel(source: string): string {
  return SOURCE_LABELS.get(source) ?? (source || NOTHING);
}

/** A target's period: `month` → `Month`. */
export function grainLabel(grain: string): string {
  return grain ? `${grain.charAt(0).toUpperCase()}${grain.slice(1)}` : NOTHING;
}

/**
 * How many widgets compute the same formula on their own. They are not linked to the metric: never add them to the
 * widgets of `usageByDashboard`. `undefined` for a metric made by hand, which no scan has counted.
 */
export function sameFormulaLabel(evidence: MetricEvidence | undefined): string | undefined {
  return evidence && countLabel(evidence.widgetCount, 'widget with the same formula', 'widgets with the same formula');
}

/** Whether any definition on the page divides two metrics, whose names then have to be loaded. */
export function hasRatio({ metric, versions }: MetricDetail): boolean {
  return [metric.draftDefinition, ...versions.map(version => version.definition)].some(definition => definition?.kind === 'ratio');
}

/** Why the metric, as it runs now, has no value for a month; `undefined` when it can be queried. */
export function runningUnavailableReason(detail: MetricDetail, byId: ReadonlyMap<number, Metric>): string | undefined {
  const { metric } = detail;
  if (metric.status === 'broken') return metric.brokenReason || 'This metric is broken';
  return definitionUnavailableReason(runningDefinitionOf(detail), byId);
}

/** The version of the pending definition: who proposed it and when. */
export function pendingVersionOf({ metric, versions }: MetricDetail): MetricVersion | undefined {
  return versions.find(version => version.id === metric.pendingVersionId);
}

/** `state` is unset for a version that was replaced or discarded. */
export interface VersionRow {
  readonly version: MetricVersion;
  readonly state?: 'running' | 'pending';
}

/** The versions from the newest to the oldest. The pending one has no effect yet, so only admins are told of it. */
export function versionRowsOf({ metric, versions }: MetricDetail, showPending: boolean): VersionRow[] {
  const stateOf = (id: number): VersionRow['state'] => {
    if (id === metric.publishedVersionId) return 'running';
    return id === metric.pendingVersionId ? 'pending' : undefined;
  };
  return versions
    .toReversed()
    .map(version => ({ version, state: stateOf(version.id) }))
    .filter(row => showPending || row.state !== 'pending');
}

export interface DashboardUsage {
  readonly id: number;
  readonly name: string;
  readonly widgets: readonly { readonly id: number; readonly name: string }[];
}

/** The linked widgets under their dashboards, in the order the server gave them. */
export function usageByDashboard(usages: readonly MetricUsage[]): DashboardUsage[] {
  return [...new Set(usages.map(usage => usage.dashboardId))].map(id => {
    const widgets = usages.filter(usage => usage.dashboardId === id);
    return {
      id,
      name: widgets[0]?.dashboardName.trim() || `Dashboard #${id}`,
      widgets: widgets.map(usage => ({ id: usage.widgetId, name: usage.widgetName.trim() || `Widget #${usage.widgetId}` }))
    };
  });
}

/** One filter in words, whatever `and` / `or` it nests; `describeFilter` alone only counts what is nested in a group. */
function conditionText(filter: JsonObject, table: TableSchema): string {
  const className = filter['class_name'];
  if (className !== 'and' && className !== 'or') return describeFilter(filterGroupsOfMetric([filter]), table);
  const parts = asArray(filter['conditions']).map(asRecord);
  return parts
    .map(part => {
      const text = conditionText(part, table);
      const needsParentheses = className === 'and' && part['class_name'] === 'or' && parts.length > 1;
      return needsParentheses ? `(${text})` : text;
    })
    .filter(Boolean)
    .join(` ${className} `);
}

/** A metric's filters, all of which have to hold, in words; `''` without any. */
export function filterText(filters: readonly JsonObject[], table: TableSchema): string {
  return conditionText({ class_name: 'and', conditions: [...filters] }, table);
}

/** `SUM(amount - discount)`: what is computed, without the filters. */
export function formulaOf(definition: SimpleDefinition): string {
  return definitionSummary({ ...definition, filters: [] }, new Map());
}

/**
 * The base table, for the names of its columns. One without columns stands in while the database loads, or when the
 * table is gone: the columns are then called as the definition calls them.
 */
export function tableOfDefinition({ dbName, tblName }: SimpleDefinition, database?: DatabaseSchema): TableSchema {
  return database?.tables.find(table => table.name === tblName) ?? { dbName, name: tblName, columns: [] };
}

/**
 * What `definitionSummary` leaves out: `sales.orders · Status equals paid · by created_at`. Two definitions may differ
 * only there. `''` for a ratio, whose summary says it all.
 */
export function definitionDetailText(definition: MetricDefinition | undefined, table?: TableSchema): string {
  if (definition?.kind !== 'simple') return '';
  const { dbName, tblName, filters, timeField } = definition;
  const filter = filterText(filters, table ?? tableOfDefinition(definition));
  return [`${dbName}.${tblName}`, filter, timeField && `by ${timeField}`].filter(Boolean).join(' · ');
}
