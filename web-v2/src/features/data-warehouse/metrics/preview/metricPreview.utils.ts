import type { Metric } from '@/core/semantic/Metric';
import { definitionOf, definitionToJson, type MetricDefinition } from '@/core/semantic/MetricDefinition';
import type { SemanticQueryResult } from '@/core/semantic/SemanticResults';
import type { TimeRange } from '@/core/semantic/SemanticService';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { definitionUnavailableReason, lastFullMonth, metricValueOf } from '../metrics.utils';
import { monthValueOf, type MonthValue } from '../value/monthValue.utils';

/** How many months the chart of a simple definition goes back. */
export const PREVIEW_MONTHS = 6;

/** What one query of the preview covers: a month, or all data without a `range`. */
export interface PreviewPeriod {
  readonly label: string;
  readonly range?: TimeRange;
}

/** The last `count` whole months before the one of `now`, oldest first. */
export function lastMonthPeriods(now: Date, count: number): PreviewPeriod[] {
  return Array.from({ length: count }, (_, index) => {
    const monthAfter = new Date(now.getFullYear(), now.getMonth() - (count - 1 - index), 1);
    const { label, ...range } = lastFullMonth(monthAfter);
    return { label, range };
  });
}

/**
 * What to ask for a definition, the period of its headline value last: each of the last six months of a simple one, the
 * last month of a ratio, all data when a time field is missing. `byId` has the components of a ratio.
 */
export function previewPeriodsOf(definition: MetricDefinition, byId: ReadonlyMap<number, Metric>, now: Date): PreviewPeriod[] {
  if (definitionUnavailableReason(definition, byId)) return [{ label: 'All data' }];
  return lastMonthPeriods(now, definition.kind === 'simple' ? PREVIEW_MONTHS : 1);
}

/** The parts of a TanStack query this reads. */
interface PeriodQuery {
  readonly data?: SemanticQueryResult;
  readonly error: unknown;
}

export function periodValueOf({ label, range }: PreviewPeriod, query: PeriodQuery): MonthValue {
  const isEmpty = !range && query.data !== undefined && metricValueOf(query.data) === null;
  return monthValueOf(label, isEmpty ? 'No data' : undefined, query);
}

export interface PreviewMonth {
  readonly label: string;
  /** `null` when the month has no data or its query failed. */
  readonly value: number | null;
}

/** The running value of the metric being edited, and how much the new definition changes it. */
export interface PreviewComparison {
  readonly running: MonthValue;
  /** 0.1 for 10% more; none when there is nothing to compare. */
  readonly change?: number;
}

export interface PreviewValues {
  readonly kind: 'values';
  readonly headline: MonthValue;
  /** The months of the chart, oldest first. */
  readonly months?: PreviewMonth[];
  /** Why some of the months (`labels`) have no answer. */
  readonly error?: { readonly message: string; readonly labels: string[] };
  readonly comparison?: PreviewComparison;
}

export type PreviewResult = PreviewValues | { readonly kind: 'failed'; readonly message: string };

/**
 * The answers to `periods` (`queries` in the same order) put together, `undefined` until all are in. The same mistake
 * usually fails every month, so one message stands for all the errors.
 */
export function previewResultOf(periods: readonly PreviewPeriod[], queries: readonly PeriodQuery[]): PreviewResult | undefined {
  const answers = periods.flatMap((period, index) => {
    const query = queries[index];
    return query ? [{ period, query, value: periodValueOf(period, query) }] : [];
  });
  const headline = answers.at(-1)?.value;
  if (!headline || answers.some(answer => answer.value.isLoading)) return undefined;

  const failed = answers.filter(({ query }) => !query.data);
  const message = toErrorMessage(failed[0]?.query.error);
  if (failed.length === answers.length) return { kind: 'failed', message };
  return {
    kind: 'values',
    headline,
    ...(answers.length > 1 && { months: answers.map(({ value: { label, value = null } }) => ({ label, value })) }),
    ...(failed.length > 0 && { error: { message, labels: failed.map(answer => answer.period.label) } })
  };
}

/** How much `value` differs from the running one, as a part of it. None from 0, which has no percentage. */
export function changeOf(running: number | undefined, value: number | undefined): number | undefined {
  if (!running || value === undefined) return undefined;
  return (value - running) / Math.abs(running);
}

const CHANGE_FORMAT = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });

/** `+10%` for 0.1, `-3.5%` for -0.035. */
export function changeText(change: number): string {
  return CHANGE_FORMAT.format(change);
}

export function comparisonOf(running: MonthValue, headline: MonthValue): PreviewComparison {
  const change = changeOf(running.value, headline.value);
  return change === undefined ? { running } : { running, change };
}

/** The definition as text: equal for two objects that mean the same. */
export function definitionKeyOf(definition: MetricDefinition | undefined): string | undefined {
  return definition && JSON.stringify(definitionToJson(definition));
}

/** The definition `definitionKeyOf` was given. */
export function definitionOfKey(key: string | undefined): MetricDefinition | undefined {
  return key === undefined ? undefined : definitionOf(JSON.parse(key));
}

export type MetricPreviewState =
  | { readonly kind: 'incomplete' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  /** `isUpdating`: these are the numbers of the definition before, until the new one is answered. */
  | (PreviewValues & { readonly isUpdating: boolean });

/**
 * What to show: `current` is the answer to the definition as it is now, `previous` the last answer there was. Only
 * numbers are worth keeping meanwhile, not an error that may just have been fixed.
 */
export function previewStateOf(isComplete: boolean, current: PreviewResult | undefined, previous: PreviewResult | undefined): MetricPreviewState {
  if (!isComplete) return { kind: 'incomplete' };
  if (current) return current.kind === 'values' ? { ...current, isUpdating: false } : current;
  return previous?.kind === 'values' ? { ...previous, isUpdating: true } : { kind: 'loading' };
}
