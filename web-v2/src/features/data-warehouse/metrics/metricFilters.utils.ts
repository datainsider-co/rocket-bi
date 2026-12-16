import { asArray, asString, isRecord, type JsonObject } from '@/core/json/json';
import { conditionBody, FilterCondition } from '@/core/query/internalFilter';

/**
 * A metric's filters all have to hold (server `MetricSqlRenderer`), while the RLS condition editor and its
 * `describeFilter` read a list of conditions as or-ed groups. These turn one into the other without changing what is
 * filtered. Always pass a metric's filters through `filterGroupsOfMetric` before giving them to the RLS code.
 */

function isGroup(filter: JsonObject): boolean {
  return filter['class_name'] === 'and' || filter['class_name'] === 'or';
}

function childrenOf(group: JsonObject): JsonObject[] {
  return asArray(group['conditions']).filter(isRecord);
}

/** The metric's filters as or-ed groups: those of a lone `or`, else one `and` of them all. */
export function filterGroupsOfMetric(filters: readonly JsonObject[]): JsonObject[] {
  const [first, ...others] = filters;
  if (!first) return [];
  if (others.length === 0) {
    if (first['class_name'] === 'and') return [first];
    const groups = first['class_name'] === 'or' ? childrenOf(first) : [];
    // An `or` that is empty or not fully readable stays whole, so it is shown rather than silently dropped.
    if (groups.length > 0 && groups.length === asArray(first['conditions']).length) return groups;
  }
  return [{ class_name: 'and', conditions: [...filters] }];
}

/** The metric filters that hold when one of the or-ed `groups` does; the reverse of `filterGroupsOfMetric`. */
export function metricFiltersOf(groups: readonly JsonObject[]): JsonObject[] {
  return groups.length > 1 ? [{ class_name: 'or', conditions: [...groups] }] : [...groups];
}

/** How many conditions the filters hold, inside `and` / `or` groups too. */
export function filterCount(filters: readonly JsonObject[]): number {
  return filters.reduce((count, filter) => count + (isGroup(filter) ? filterCount(childrenOf(filter)) : 1), 0);
}

/** The conditions the server runs in a metric (`MetricValidator`), fewer than the condition editor offers. */
const SUPPORTED_CLASSES: ReadonlySet<string> = new Set([
  'equal',
  'not_equal',
  'greater_than',
  'greater_than_or_equal',
  'less_than',
  'less_than_or_equal',
  'in',
  'not_in',
  'null',
  'not_null',
  'between'
]);

/** In `unsupportedFilterClasses`: a condition on something else than a plain column of a table. */
export const UNSUPPORTED_COLUMN = 'unsupported_column';

/** A calculated or expression field is not a `table_field`; a nested column is read with a scalar function. */
function isOnPlainColumn(condition: JsonObject): boolean {
  const field = condition['field'];
  // The server writes `scalar_function`; the camelCase key is refused too, as the server would ignore it.
  return isRecord(field) && field['class_name'] === 'table_field' && !condition['scalar_function'] && !condition['scalarFunction'];
}

function unsupportedPartsOf(filter: JsonObject): string[] {
  if (isGroup(filter)) return childrenOf(filter).flatMap(unsupportedPartsOf);
  const className = asString(filter['class_name'], 'unknown');
  const isSupported = SUPPORTED_CLASSES.has(className);
  const needsColumn = isSupported || 'field' in filter;
  return [...(isSupported ? [] : [className]), ...(needsColumn && !isOnPlainColumn(filter) ? [UNSUPPORTED_COLUMN] : [])];
}

/**
 * What the server would refuse in a metric's filters, each once: the `class_name`s it doesn't run, and
 * `UNSUPPORTED_COLUMN` for a condition on a calculated or nested column. It doesn't check that columns belong to the
 * metric's base table.
 */
export function unsupportedFilterClasses(filters: readonly JsonObject[]): string[] {
  return [...new Set(filters.flatMap(unsupportedPartsOf))];
}

/** The condition editor's name of each `class_name` (`match_regex` → `matches regex`). */
const CONDITION_NAMES: ReadonlyMap<unknown, string> = new Map(
  Object.values(FilterCondition).map(name => [conditionBody(name, ['1', '2'])?.['class_name'], name])
);

/** The result of `unsupportedFilterClasses` as a message for the form; `undefined` when there is nothing to refuse. */
export function unsupportedFilterMessage(classes: readonly string[]): string | undefined {
  if (classes.length === 0) return undefined;
  const names = classes.map(name =>
    name === UNSUPPORTED_COLUMN ? 'calculated or nested columns' : (CONDITION_NAMES.get(name) ?? name.replaceAll('_', ' '))
  );
  return `Metric filters can't use: ${names.join(', ')}`;
}
