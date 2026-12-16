import type { Metric, MetricEvidence } from '@/core/semantic/Metric';
import type { MeasureExpr, MeasureOperator, MetricDefinition, SimpleDefinition } from '@/core/semantic/MetricDefinition';
import type { SemanticQueryResult } from '@/core/semantic/SemanticResults';
import type { TimeRange } from '@/core/semantic/SemanticService';
import { countLabel } from '@/shared/listing/listing.utils';
import { toIdentifier } from '@/shared/schema/identifier.utils';
import { filterCount } from './metricFilters.utils';

/** Role id the server gives organization admins (`Roles.ADMIN`), the only ones who may change metrics. */
export const ADMIN_ROLE_ID = 11;

export function isOrgAdmin(roles: readonly number[]): boolean {
  return roles.includes(ADMIN_ROLE_ID);
}

/** What people call the metric. */
export function metricTitle(metric: Metric): string {
  return metric.displayName || metric.name;
}

/**
 * `12 widgets with the same formula`: those the last scan found computing it by themselves, not the widgets linked to
 * the metric. `undefined` for a metric made by hand, which no scan has counted.
 */
export function sameFormulaText(evidence: MetricEvidence | undefined): string | undefined {
  return evidence && `${countLabel(evidence.widgetCount, 'widget', 'widgets')} with the same formula`;
}

/** Shown where there is no value. */
const NO_VALUE = '—';

const PRECEDENCE: Readonly<Record<MeasureOperator, number>> = { '+': 1, '-': 1, '*': 2, '/': 2 };

/** A number ≥ 0 in plain digits: the server's parser doesn't read the exponent of `1e+21` or `1e-7`. */
function plainNumber(value: number): string {
  const [mantissa = '', exponent] = String(value).split('e');
  if (exponent === undefined) return mantissa;
  const digits = mantissa.replace('.', '');
  const shift = Number(exponent);
  return shift < 0 ? `0.${'0'.repeat(-shift - 1)}${digits}` : digits.padEnd(shift + 1, '0');
}

/**
 * The formula as text that the server's parser (`MeasureParser`, left associative) reads back into the same tree, with
 * no other parentheses than that takes. The grammar has no minus sign, so a negative number, which only a definition
 * sent straight to the API can hold, is written `0 - 5`: another tree with the same value.
 */
export function formulaText(expr: MeasureExpr): string {
  if (expr.kind === 'column') return expr.column;
  if (expr.kind === 'number') {
    if (expr.value >= 0) return plainNumber(expr.value);
    return formulaText({ kind: 'binary', op: '-', left: { kind: 'number', value: 0 }, right: { kind: 'number', value: -expr.value } });
  }
  const precedence = PRECEDENCE[expr.op];
  return `${operandText(expr.left, precedence)} ${expr.op} ${operandText(expr.right, precedence + 1)}`;
}

/** An operand, in parentheses when its own operator binds less than `precedence`. */
function operandText(expr: MeasureExpr, precedence: number): string {
  const isNegative = expr.kind === 'number' && expr.value < 0;
  const own = expr.kind === 'binary' ? PRECEDENCE[expr.op] : isNegative ? PRECEDENCE['-'] : Infinity;
  return own < precedence ? `(${formulaText(expr)})` : formulaText(expr);
}

/**
 * A definition in one line: `SUM(amount - discount) · 1 filter`, or `Revenue ÷ Orders` for a ratio. A component
 * missing from `metricNames` (display names by id) shows as `#<id>`, a definition this client can't read as `—`.
 */
export function definitionSummary(definition: MetricDefinition | undefined, metricNames: ReadonlyMap<number, string>): string {
  if (!definition) return NO_VALUE;
  if (definition.kind === 'ratio') {
    const nameOf = (id: number) => metricNames.get(id) ?? `#${id}`;
    return `${nameOf(definition.numeratorId)} ÷ ${nameOf(definition.denominatorId)}`;
  }
  const text = `${definition.aggregation.replace('_', ' ')}(${formulaText(definition.measure)})`;
  const count = filterCount(definition.filters);
  return count === 0 ? text : `${text} · ${count} filter${count === 1 ? '' : 's'}`;
}

/** `YYYY-MM-DD` of the date in the browser's time zone; `toISOString` would give the UTC day. */
function localDay(date: Date): string {
  const pad = (value: number, length: number) => String(value).padStart(length, '0');
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

/** The first day of the month `count` months before the one of `now`. */
function monthStart(now: Date, count: number): Date {
  return new Date(now.getFullYear(), now.getMonth() - count, 1);
}

/** The last `count` (≥ 1) whole months before the one of `now`, in local time. `to` is excluded. */
export function lastFullMonths(now: Date, count: number): TimeRange {
  return { from: localDay(monthStart(now, count)), to: localDay(monthStart(now, 0)) };
}

/** The whole month before the one of `now`, in local time, labelled `Nov 2026`. `to` is excluded. */
export function lastFullMonth(now: Date): TimeRange & { label: string } {
  const label = monthStart(now, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  return { ...lastFullMonths(now, 1), label };
}

/** The definition a metric carries: list items have `definition`, other responses at most a draft's. */
function carriedDefinitionOf(metric: Metric): MetricDefinition | undefined {
  return metric.definition ?? metric.draftDefinition;
}

/**
 * Why a definition has no value for a month, or `undefined` when it can be queried. A ratio's component that `byId`
 * lacks, or whose definition can't be read, gives no reason: it may just not be loaded, so the query is left to run
 * and the server says what is wrong. Load the components first to avoid a query that is bound to fail.
 */
export function definitionUnavailableReason(
  definition: MetricDefinition | undefined,
  byId: ReadonlyMap<number, Metric>
): string | undefined {
  if (!definition) return "This metric's definition can't be read";
  if (definition.kind === 'simple') return definition.timeField ? undefined : 'This metric has no time field';
  for (const id of [definition.numeratorId, definition.denominatorId]) {
    const component = byId.get(id);
    if (!component) continue;
    const name = `"${component.displayName || component.name}"`;
    if (component.status === 'broken') return `${name} is broken`;
    const part = carriedDefinitionOf(component);
    if (part?.kind === 'simple' && !part.timeField) return `${name} has no time field`;
  }
  return undefined;
}

/**
 * Why the metric has no value for a month, or `undefined` when it can be queried; see `definitionUnavailableReason`.
 * For list items: the metric of a `MetricDetail` lacks the definition once certified, so there use
 * `definitionUnavailableReason(runningDefinitionOf(detail), byId)`.
 */
export function valueUnavailableReason(metric: Metric, byId: ReadonlyMap<number, Metric>): string | undefined {
  if (metric.status === 'broken') return metric.brokenReason || 'This metric is broken';
  return definitionUnavailableReason(carriedDefinitionOf(metric), byId);
}

export type MetricFormat = { kind: 'number' } | { kind: 'percent' } | { kind: 'currency'; code: string };

const CURRENCY_PREFIX = 'currency:';

/** `Metric.format` read; anything unknown is a number. A currency's `code` is as stored, maybe not a valid one. */
export function parseFormat(format?: string): MetricFormat {
  if (format === 'percent') return { kind: 'percent' };
  if (format?.startsWith(CURRENCY_PREFIX)) return { kind: 'currency', code: format.slice(CURRENCY_PREFIX.length) };
  return { kind: 'number' };
}

/** What `Intl` takes as a currency code, known or not; it throws on anything else. */
const CURRENCY_CODE = /^[A-Za-z]{3}$/;

function numberOptionsOf(value: number, format: MetricFormat): Intl.NumberFormatOptions {
  if (format.kind === 'percent') return { style: 'percent', maximumFractionDigits: 1 };
  if (format.kind === 'currency' && CURRENCY_CODE.test(format.code)) return { style: 'currency', currency: format.code };
  // A small number keeps its digits instead of being rounded to 0.
  return Math.abs(value) < 1 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 2 };
}

/** A metric's value as its `format` says: `12.3%` for 0.123 in percent. `—` without a value. */
export function formatMetricValue(value: number | null | undefined, format?: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_VALUE;
  return new Intl.NumberFormat('en-US', numberOptionsOf(value, parseFormat(format))).format(value);
}

/** The value of a query for one metric without dimensions: the last cell of the first row, `null` if not a number. */
export function metricValueOf(result: SemanticQueryResult): number | null {
  const cell = result.records[0]?.at(-1);
  const value = typeof cell === 'string' && cell.trim() !== '' ? Number(cell) : cell;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

const MAX_NAME_LENGTH = 63;

/** The names the server takes (`MetricValidator`). */
export const METRIC_NAME_PATTERN = /^[a-z][a-z0-9_]{0,62}$/;

/**
 * The name suggested for a display name, as the server names scanned metrics (`MetricNames.normalize`):
 * `Doanh thu thuần` → `doanh_thu_thuan`. `''` when no ASCII letter or digit is left (empty, symbols only, `売上`): the
 * user then has to type one.
 */
export function metricNameOf(displayName: string): string {
  const name = toIdentifier(displayName).toLowerCase().replace(/^_|_$/g, '');
  if (name === '') return '';
  return (/^[a-z]/.test(name) ? name : `m_${name}`).slice(0, MAX_NAME_LENGTH);
}

export type RatioWarning = 'different_tables' | 'no_time_field';

/** What to warn about a ratio of these two definitions, as far as the parts picked so far tell. */
export function ratioWarnings(numerator?: SimpleDefinition, denominator?: SimpleDefinition): RatioWarning[] {
  const warnings: RatioWarning[] = [];
  if (numerator && denominator && (numerator.dbName !== denominator.dbName || numerator.tblName !== denominator.tblName)) {
    warnings.push('different_tables');
  }
  if ([numerator, denominator].some(part => part && !part.timeField)) warnings.push('no_time_field');
  return warnings;
}
