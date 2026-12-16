import { asArray, isRecord, type JsonObject } from '@/core/json/json';
import { conditionBody, FilterCondition } from '@/core/query/internalFilter';
import type { TableSchema } from '@/core/schema/SchemaService';
import { conditionsOfGroups, filterGroupsOf } from '../../schema/rls/rlsFilter.utils';
import { filterCount, filterGroupsOfMetric, metricFiltersOf, unsupportedFilterClasses, unsupportedFilterMessage } from '../metricFilters.utils';

/** Placeholder values, to learn the `class_name` a condition writes. */
const PROBE = ['1', '2'];

function isSupported(condition: FilterCondition): boolean {
  const probe = { ...conditionBody(condition, PROBE), field: { class_name: 'table_field' } };
  return unsupportedFilterClasses([probe]).length === 0;
}

/** The conditions of the shared editor that the server runs in a metric. */
export const METRIC_FILTER_CONDITIONS: readonly FilterCondition[] = Object.values(FilterCondition).filter(isSupported);

/** What the server takes as left out: `null`, and `is_include_null: false`. */
function isDefault(key: string, value: unknown): boolean {
  return value === null || value === undefined || (key === 'is_include_null' && value === false);
}

/** JSON with its keys sorted, defaults left out and plain values as text, as the server reads `5` and `"5"` alike. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join()}]`;
  if (!isRecord(value)) return JSON.stringify(String(value));
  const keys = Object.keys(value).filter(key => !isDefault(key, value[key]));
  return `{${keys.toSorted().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`)}}`;
}

/** A condition on a column. The column's type makes no difference: the server takes the table's. */
function conditionKey({ field, possible_values: values, ...rest }: JsonObject): string {
  const { field_type: _type, ...column } = isRecord(field) ? field : { field };
  return stableJson({ ...rest, field: column, ...(Array.isArray(values) && { values: [...new Set(values.map(String))].toSorted() }) });
}

/** The conditions of a group; those of a group of the same kind inside it are its own. */
function groupParts(className: string, conditions: readonly unknown[]): string[] {
  return conditions.flatMap(condition => {
    if (!isRecord(condition)) return [stableJson(condition)];
    const inner = condition['class_name'];
    if (inner !== 'and' && inner !== 'or') return [conditionKey(condition)];
    const parts = groupParts(inner, asArray(condition['conditions']));
    // A group of one is that one; an empty group is kept, it is not the same as no filter.
    return parts.length === 1 || (parts.length > 0 && inner === className) ? parts : [groupKey(inner, parts)];
  });
}

function groupKey(className: string, parts: readonly string[]): string {
  return `${className}(${parts.toSorted().join()})`;
}

/**
 * What a metric's filters mean, as a text that is the same for filters that keep the same rows: the condition editor
 * wraps them in other groups, drops defaults and writes numbers as text. The top-level filters all have to hold, as in
 * `filterGroupsOfMetric`.
 */
export function filtersKey(filters: readonly JsonObject[]): string {
  return groupKey('and', groupParts('and', filters));
}

export function sameFilters(a: readonly JsonObject[], b: readonly JsonObject[]): boolean {
  return filtersKey(a) === filtersKey(b);
}

/**
 * Why the filters of the condition editor can't be applied. It shows `shown` conditions and leaves those without
 * values out of `filters`, which would change the metric without a word.
 */
export function filterProblem(filters: readonly JsonObject[], shown: number): string | undefined {
  if (filterCount(filters) < shown) return 'Give every condition a value, or remove it';
  return unsupportedFilterMessage(unsupportedFilterClasses(filters));
}

/**
 * What opening the filters in the condition editor and applying them as they are would lose: conditions it can't show
 * (a group inside a group, a condition the column's type does not offer), or values it changes (blanks).
 */
export function editLossMessage(filters: readonly JsonObject[], table: TableSchema): string | undefined {
  const { groups, skipped } = filterGroupsOf(filterGroupsOfMetric(filters), table);
  const outcome = "which changes the metric's value. Cancel to keep the filters as they are.";
  if (skipped === 1) return `1 condition can't be edited here. Apply removes it, ${outcome}`;
  if (skipped > 1) return `${skipped} conditions can't be edited here. Apply removes them, ${outcome}`;
  if (sameFilters(filters, metricFiltersOf(conditionsOfGroups(groups)))) return undefined;
  return `Some values, such as blank ones, can't be edited here. Apply drops them, ${outcome}`;
}
