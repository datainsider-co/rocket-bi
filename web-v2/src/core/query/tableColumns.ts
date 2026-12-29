import { asArray, asRecord, asString, getPath, isRecord, type JsonObject } from '@/core/json/json';
import { isSameField, tableKeyOf } from '@/core/schema/fieldKeys';
import { vizKey } from './vizOptions';

/** What the server does with the columns of a table's query. */

export const TABLE_SETTING = 'table_chart_setting';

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
  return isGroupedQuery(columns) ? isAggregateColumn(formatter) : functionClassOf(formatter) === 'select';
}

/**
 * A flatten table's setting with its formatters as its last columns, for the query only: the server skips `formatters`
 * there, though it hands back the `formatter_key` of any column. It gives each key by the column's place in the
 * request, so the columns it won't return are left out.
 */
export function withFormatterColumns(setting: JsonObject): JsonObject {
  if (setting['class_name'] !== TABLE_SETTING) return setting;
  const columns = asArray(setting['columns']).filter(isRecord);
  const formatters = asArray(setting['formatters'])
    .filter(isRecord)
    .filter(formatter => fitsQuery(formatter, columns) && !repeatsItsColumn(formatter, columns));
  return formatters.length > 0 ? { ...setting, columns: [...returnedColumnsOf(columns), ...formatters] } : setting;
}
