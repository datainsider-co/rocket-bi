import { asArray, asRecord, asString, getPath, isRecord, type JsonObject } from '@/core/json/json';
import { isSameField, tableKeyOf } from '@/core/schema/fieldKeys';
import { vizKey } from './vizOptions';

/** What the server does with the columns of a table's query. */

export const TABLE_SETTING = 'table_chart_setting';
/** The collapse table's. */
export const GROUP_TABLE_SETTING = 'group_table_chart_setting';

export const functionClassOf = (column: unknown) => asString(getPath(column, ['function', 'class_name']));
export const isGroupColumn = (column: unknown) => functionClassOf(column) === 'group';

/** The server's aggregate functions (`Function.isAggregateFunc`). */
const AGGREGATES = new Set(['min', 'max', 'sum', 'count', 'count_distinct', 'avg', 'first', 'last', 'count_all', 'select_expr', 'select_expression', 'metric']);

const isAggregateColumn = (column: unknown) => AGGREGATES.has(functionClassOf(column));

/** Whether the query groups its rows or sums them up, so that it can't list a plain column (`select`) beside them. */
export function isGroupedQuery(columns: readonly unknown[]): boolean {
  return columns.some(column => isGroupColumn(column) || isAggregateColumn(column));
}

/**
 * A flatten table's columns in the order the server returns them, which its header keys count by. With a group by it
 * puts the group by columns first, then the aggregates, and leaves out the others (`select`).
 */
export function returnedColumnsOf<T>(columns: readonly T[]): readonly T[] {
  if (!columns.some(isGroupColumn)) return columns;
  return [...columns.filter(isGroupColumn), ...columns.filter(isAggregateColumn)];
}

const fieldOf = (column: unknown) => asRecord(getPath(column, ['function', 'field']));

/** Whether a formatter asks for what the column it formats already shows. */
function repeatsItsColumn(formatter: JsonObject, columns: readonly JsonObject[]): boolean {
  const key = asString(formatter['formatter_key']);
  return columns.some(
    column =>
      vizKey(asString(column['name'])) === key.slice(0, key.lastIndexOf('_')) &&
      functionClassOf(column) === functionClassOf(formatter) &&
      isSameField(fieldOf(column), fieldOf(formatter))
  );
}

/** Whether a formatter reads its field the way the table's query does: plain fields and aggregates can't be mixed. */
function suitsGrouping(formatter: JsonObject, columns: readonly JsonObject[]): boolean {
  return isGroupedQuery(columns) ? isAggregateColumn(formatter) : functionClassOf(formatter) === 'select';
}

/**
 * Whether a flatten table's query can take a formatter. Those v1 saved were never queried, so they may hold what fails
 * the whole query: a plain field beside aggregates or the other way around, a measure read by anything but its own
 * expression, or a table the chart does not use, which may have no relationship to the chart's.
 */
function fitsQuery(formatter: JsonObject, columns: readonly JsonObject[]): boolean {
  const field = fieldOf(formatter);
  const isMeasure = field['class_name'] === 'expression_field';
  if (isMeasure !== (functionClassOf(formatter) === 'select_expression')) return false;
  if (!columns.some(column => tableKeyOf(fieldOf(column)) === tableKeyOf(field))) return false;
  return suitsGrouping(formatter, columns);
}

/**
 * The server names a column in SQL by its function, so a formatter reading what another column shows would be a second
 * column of that name, which fails the query. The alias is not the formatter's name: v1's hold the column's label, and
 * some engines write an alias unquoted.
 */
function withAlias(formatter: JsonObject, index: number): JsonObject {
  return { ...formatter, function: { ...asRecord(formatter['function']), alias_name: `__formatter_${index}__` } };
}

/**
 * A table's setting with the formatters its query can take, for the query only.
 *
 * A flatten table gets them as its last columns: the server skips `formatters` there, though it hands back the
 * `formatter_key` of any column. It gives each key by the column's place in the request, so the columns it won't return
 * are left out. A collapse table's are queried by the server, which counts its columns by them: one that does not suit
 * the grouping, as after a tab control's change, would hide a real column.
 */
export function withFormatterColumns(setting: JsonObject): JsonObject {
  const columns = asArray(setting['columns']).filter(isRecord);
  const saved = asArray(setting['formatters']).filter(isRecord);
  if (setting['class_name'] === GROUP_TABLE_SETTING) {
    const formatters = saved.filter(formatter => suitsGrouping(formatter, columns));
    return formatters.length < saved.length ? { ...setting, formatters } : setting;
  }
  if (setting['class_name'] !== TABLE_SETTING) return setting;
  const formatters = saved.filter(formatter => fitsQuery(formatter, columns) && !repeatsItsColumn(formatter, columns)).map(withAlias);
  return formatters.length > 0 ? { ...setting, columns: [...returnedColumnsOf(columns), ...formatters] } : setting;
}
