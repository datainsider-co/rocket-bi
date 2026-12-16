import type { Metric } from '@/core/semantic/Metric';
import type { SimpleDefinition } from '@/core/semantic/MetricDefinition';
import { ratioWarnings, type RatioWarning } from '../metrics.utils';
import type { SelectOption } from './baseTable.utils';

const find = (metrics: readonly Metric[] | undefined, id: number | null) => metrics?.find(metric => metric.id === id);

/** Scanned metrics can share a display name, so the code goes with it. */
const labelOf = (metric: Metric) => `${metric.displayName || metric.name} (${metric.name})`;

interface ComponentPick {
  /** The metric being edited, which can't be a part of itself. */
  readonly selfId?: number;
  readonly pickedId?: number | null;
}

/**
 * The metrics a ratio can be made of: simple ones (`metrics` holds no others) that are not broken. The one picked is
 * always among them, whatever became of it, so the select names it.
 */
export function componentOptions(metrics: readonly Metric[] | undefined, { selfId, pickedId = null }: ComponentPick): SelectOption<number>[] {
  const options = (metrics ?? [])
    .filter(metric => metric.status !== 'broken' && metric.id !== selfId)
    .map(metric => ({ value: metric.id, label: labelOf(metric) }));
  if (pickedId === null || options.some(option => option.value === pickedId)) return options;
  const picked = find(metrics, pickedId);
  return [...options, { value: pickedId, label: picked ? labelOf(picked) : `Metric #${pickedId}` }];
}

/** Why the metric picked can't be a part of a ratio any more; nothing while `metrics` are not loaded. */
export function componentProblem(metrics: readonly Metric[] | undefined, id: number | null): string | undefined {
  if (!metrics || id === null) return undefined;
  const metric = find(metrics, id);
  if (!metric) return 'This metric was deleted or is no longer a simple metric';
  if (metric.status !== 'broken') return undefined;
  return metric.brokenReason ? `This metric is broken: ${metric.brokenReason}` : 'This metric is broken';
}

const WARNING_TEXTS: Readonly<Record<RatioWarning, string>> = {
  different_tables: 'Works in the catalog and chatbot, but cannot be used in widgets yet',
  no_time_field: 'No per-period values: a component has no time field'
};

function simpleDefinitionOf(metrics: readonly Metric[] | undefined, id: number | null): SimpleDefinition | undefined {
  const definition = find(metrics, id)?.definition;
  return definition?.kind === 'simple' ? definition : undefined;
}

/** What to say under the two selects. */
export function ratioWarningTexts(metrics: readonly Metric[] | undefined, numeratorId: number | null, denominatorId: number | null): string[] {
  return ratioWarnings(simpleDefinitionOf(metrics, numeratorId), simpleDefinitionOf(metrics, denominatorId)).map(warning => WARNING_TEXTS[warning]);
}
