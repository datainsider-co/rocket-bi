import { isEqual } from 'lodash-es';
import { asArray, asRecord, asString, isRecord, type JsonObject } from '@/core/json/json';
import { isPivotTableSetting, pivotColumnsOf } from '@/core/query/pivotQuery';
import { GROUP_TABLE_SETTING, isGroupedQuery, returnedColumnsOf, TABLE_SETTING } from '@/core/query/tableColumns';
import { toStoredKeys, vizKey } from '@/core/query/vizOptions';
import { fieldKeyOf, isSameField } from '@/core/schema/fieldKeys';
import { isNumberType } from '@/core/schema/fieldTypes';
import { vizOptionsOf } from './vizChanges';

/**
 * The hidden columns a table queries for its conditional formatting (`setting.formatters`, v1
 * `ConditionalFormattingUtils.buildTableColumns`): one for each formatting that reads more than the cell it colors.
 */

/** The formattings that can read another field; data bars always draw the column's own value. */
export type FormatterType = 'backgroundColor' | 'color' | 'icon';

/** How v1 ends the `formatter_key` of each formatting. */
const KEY_SUFFIXES: Readonly<Record<FormatterType, string>> = { backgroundColor: 'background', color: 'color', icon: 'icon' };

export const FORMATTER_TYPES = Object.keys(KEY_SUFFIXES) as FormatterType[];

/** The `formatter_key` by which the server hands a column's formatter back. */
export function formatterKeyOf(columnName: string, type: FormatterType): string {
  return `${vizKey(columnName)}_${KEY_SUFFIXES[type]}`;
}

const NUMBER_SUMMARIZATIONS = ['sum', 'avg', 'min', 'max', 'count', 'count_distinct'] as const;
const OTHER_SUMMARIZATIONS = ['count', 'count_distinct'] as const;
const FIELD_VALUE_SUMMARIZATIONS = ['first', 'last'] as const;

/**
 * The functions that can read `field` for a formatting, the default one first (v1
 * `FormattingOptions.getSummarizationOptions`); none when the query can't read it. A query that lists rows selects the
 * field: an aggregate without a group by would break it, though v1 saved `count` there for text and dates. A measure is
 * an aggregate itself, which only its own expression can read.
 */
export function summarizationsOf(formatType: string, field: unknown, grouped: boolean): readonly string[] {
  const { class_name: className, field_type: type } = toStoredKeys(asRecord(field));
  const byValue = formatType === 'fieldValue';
  if (className === 'expression_field') return grouped && !byValue ? ['select_expression'] : [];
  if (!grouped) return ['select'];
  if (byValue) return FIELD_VALUE_SUMMARIZATIONS;
  return isNumberType(asString(type)) ? NUMBER_SUMMARIZATIONS : OTHER_SUMMARIZATIONS;
}

/**
 * The function a formatting reads its field with: the saved one while the query can run it, else that of the column
 * (`columnFunction`) on the column's own field, else the default; empty when there is none.
 */
export function summarizationOf(config: JsonObject, grouped: boolean, columnFunction?: unknown): string {
  const allowed = summarizationsOf(asString(config['formatType']), config['baseOnField'], grouped);
  const queried = asRecord(columnFunction);
  const own = isSameField(config['baseOnField'], queried['field']) ? queried['class_name'] : undefined;
  return [config['summarization'], own].map(value => asString(value)).find(name => allowed.includes(name)) ?? asString(allowed[0]);
}

/** Functions that show the field as it is. */
const PLAIN_FUNCTIONS = new Set(['group', 'select', 'select_distinct']);

/**
 * Whether a column's cell already is the value its formatting reads, so that it needs no formatter column. A group by
 * column's text or date has no place on a scale and matches no number: it is read by field value only, and counted
 * otherwise, as v1 did. A table that lists rows can't count, though v1 saved `count` there too.
 */
export function readsOwnCell(config: JsonObject, columnFunction: unknown): boolean {
  const queried = asRecord(columnFunction);
  if (!isSameField(config['baseOnField'], queried['field'])) return false;
  const className = asString(queried['class_name']);
  if (!PLAIN_FUNCTIONS.has(className)) return summarizationOf(config, true, queried) === className;
  const type = asString(toStoredKeys(asRecord(config['baseOnField']))['field_type']);
  return className !== 'group' || config['formatType'] === 'fieldValue' || isNumberType(type);
}

/** v1 `ConditionalFormattingUtils.canEnableMinMax`: numbers and aggregates have a range, first and last don't. */
function hasRange(className: string, field: JsonObject): boolean {
  if (className === 'first' || className === 'last') return false;
  return !PLAIN_FUNCTIONS.has(className) || isNumberType(asString(field['field_type']));
}

/**
 * The formatter columns of the stored viz options for `columns`, the ones a table can format; formattings of other
 * columns, left by a column removed since, get none. The server compares a pivot table's labels by what they contain,
 * so no name may be part of another: v1's held the name of the column they format.
 */
export function formatterColumnsOf(options: JsonObject, columns: readonly JsonObject[], grouped: boolean): JsonObject[] {
  const formattings = asRecord(vizOptionsOf(options)['conditionalFormatting']);
  const formatters = new Map<string, JsonObject>();
  for (const column of columns) {
    const name = asString(column['name']);
    const formatting = asRecord(formattings[vizKey(name)]);
    for (const type of FORMATTER_TYPES) {
      const config = asRecord(formatting[type]);
      const key = formatterKeyOf(name, type);
      if (config['enabled'] !== true || fieldKeyOf(config['baseOnField']) === '' || readsOwnCell(config, column['function']) || formatters.has(key)) continue;
      const className = summarizationOf(config, grouped, column['function']);
      if (className === '') continue;
      const field = toStoredKeys(asRecord(config['baseOnField']));
      const ranged = hasRange(className, field);
      formatters.set(key, {
        name: `__formatter_${formatters.size}__`,
        function: { class_name: className, field },
        is_horizontal_view: false,
        is_collapse: false,
        is_calc_group_total: ranged,
        is_calc_min_max: ranged,
        formatter_key: key
      });
    }
  }
  return [...formatters.values()];
}

/** Whether a table's query groups, which decides the functions its formatters can use; `undefined` for other charts. */
export function isGroupedTable(setting: JsonObject): boolean | undefined {
  if (isPivotTableSetting(setting)) return true;
  if (setting['class_name'] !== TABLE_SETTING && setting['class_name'] !== GROUP_TABLE_SETTING) return undefined;
  return isGroupedQuery(asArray(setting['columns']));
}

/**
 * The formatters of a table's setting, from its options; `undefined` for other charts. Under columns across, a pivot
 * table's rows can't be formatted: the server returns formatters beside the values only.
 */
export function tableFormattersOf(setting: JsonObject): JsonObject[] | undefined {
  const grouped = isGroupedTable(setting);
  if (grouped === undefined) return undefined;
  const options = asRecord(setting['options']);
  if (!isPivotTableSetting(setting)) return formatterColumnsOf(options, returnedColumnsOf(asArray(setting['columns']).filter(isRecord)), grouped);
  const rows = pivotColumnsOf(setting, 'columns').length > 0 ? [] : pivotColumnsOf(setting, 'rows');
  return formatterColumnsOf(options, [...rows, ...pivotColumnsOf(setting, 'values')], grouped);
}

/**
 * A stored setting with other viz options. A table's formatters are built again only when its conditional formatting
 * changed: a chart of v1 otherwise keeps the ones it was saved with.
 */
export function withOptions(setting: JsonObject, options: JsonObject): JsonObject {
  const next = { ...setting, options };
  const formattingOf = (stored: unknown) => vizOptionsOf(asRecord(stored))['conditionalFormatting'];
  if (isEqual(formattingOf(setting['options']), formattingOf(options))) return next;
  const formatters = tableFormattersOf(next);
  return formatters ? { ...next, formatters } : next;
}
