import { cloneDeep, get, groupBy, set } from 'lodash-es';
import type { VizChanges } from '@/core/chart-builder/vizChanges';
import { ChartType } from '@/core/chart-builder/chartType';
import { asArray, asRecord, asString, isRecord, type JsonObject } from '@/core/json/json';
import { vizKey, type VizOptions } from '@/core/query/vizOptions';
import { pivotColumnsOf } from '@/core/query/pivotQuery';
import { AggregationType } from '@/core/chart-builder/FunctionData';
import { readsOwnCell, summarizationOf, summarizationsOf } from '@/core/chart-builder/formatterColumns';
import { databaseOf, fieldKeyOf, isSameField, tableKeyOf, tableNameOf } from '@/core/schema/fieldKeys';
import { isNumberType, isTextType } from '@/core/schema/fieldTypes';
import type { FieldNode, TableNode } from '../../field-tree/fieldTree.utils';
import type { SettingOptionGroup } from '@/shared/settings/settingOption';
import { TEXT_COLOR, type SettingOption } from '../settingOptions';

/** A table's Field formatting and Conditional formatting tabs (v1 `FieldFormattingTab`, `ConditionalFormattingTab`). */

export interface ColumnChoice extends SettingOption {
  /** The column's name, as v1 labels its formatting. */
  readonly name: string;
  readonly field: JsonObject;
  /** The column's function (`select`, `sum`, ...), v1's default summarization. */
  readonly functionClass: string;
  /** Numbers or an aggregation: the columns with min / max, data bars and computed colors. */
  readonly numeric: boolean;
}

const NOT_AGGREGATE = new Set(['select', 'select_distinct', 'group', '']);

/** The query's columns to pick from, keyed like v1 (`vizKey` of the name). */
export function columnChoicesOf(columns: readonly unknown[]): ColumnChoice[] {
  return columns.filter(isRecord).map(column => {
    const name = asString(column['name']);
    const fn = asRecord(column['function']);
    const field = asRecord(fn['field']);
    const functionClass = asString(fn['class_name']);
    return { label: name, value: vizKey(name), name, field, functionClass, numeric: !NOT_AGGREGATE.has(functionClass) || isNumberType(asString(field['field_type'])) };
  });
}

/**
 * The columns a table shows as headers, for its formatting tabs (v1 `TableSetting.columns`): a collapse table that
 * groups shows its first group by column, which holds every group, then its aggregated columns; other tables show
 * every column.
 */
export function shownColumnsOf(collapse: boolean, columns: readonly unknown[]): unknown[] {
  const classOf = (column: unknown) => asString(asRecord(asRecord(column)['function'])['class_name']);
  const firstGroup = columns.find(column => classOf(column) === 'group');
  if (!collapse || !firstGroup) return [...columns];
  return [firstGroup, ...columns.filter(column => !NOT_AGGREGATE.has(classOf(column)))];
}

/** The columns of a table's Field formatting and Conditional formatting tabs. */
export interface FormattingColumns {
  readonly field: readonly unknown[];
  readonly conditional: readonly unknown[];
}

/**
 * A pivot table's (v1 `PivotSetting.formattingColumns`, `conditionalFormattingColumns`): its first row group and its
 * values; under columns across, a value cell stands for one column value only, so only values get conditional
 * formatting.
 */
export function pivotFormattingColumnsOf(setting: JsonObject): FormattingColumns {
  const values = pivotColumnsOf(setting, 'values');
  const field = [...pivotColumnsOf(setting, 'rows').slice(0, 1), ...values];
  return { field, conditional: pivotColumnsOf(setting, 'columns').length > 0 ? values : field };
}

/**
 * The columns each formatting tab lists, by chart type: a pivot table's (`pivotFormattingColumnsOf`), or the columns a
 * flatten or collapse table shows (`shownColumnsOf`) in both.
 */
export function formattingChoicesOf(chartType: string, setting: JsonObject): { field: ColumnChoice[]; conditional: ColumnChoice[] } {
  if (chartType === ChartType.PivotTable) {
    const { field, conditional } = pivotFormattingColumnsOf(setting);
    return { field: columnChoicesOf(field), conditional: columnChoicesOf(conditional) };
  }
  const shown = columnChoicesOf(shownColumnsOf(chartType === ChartType.CollapseTable, asArray(setting['columns'])));
  return { field: shown, conditional: shown };
}

// Field formatting

export const FIELD_DEFAULTS = { color: TEXT_COLOR, backgroundColor: '#fff', align: 'left', precision: 2 } as const;

export const fieldPath = (key: string, path: string) => `fieldFormatting.${key}.${path}`;

/** v1: applying the formatting to a part saves its colors and alignment as shown. */
export function fieldApplyChanges(viz: VizOptions, key: string, part: 'applyHeader' | 'applyValues' | 'applyTotals', enabled: boolean): VizChanges {
  const read = (path: string, fallback: string) => {
    const value: unknown = get(viz, fieldPath(key, path));
    return typeof value === 'string' ? value : fallback;
  };
  return {
    [fieldPath(key, part)]: enabled,
    [fieldPath(key, 'backgroundColor')]: read('backgroundColor', FIELD_DEFAULTS.backgroundColor),
    [fieldPath(key, 'style.color')]: read('style.color', FIELD_DEFAULTS.color),
    [fieldPath(key, 'align')]: read('align', FIELD_DEFAULTS.align)
  };
}

/**
 * v1 `FieldFormattingTab.handleRevert`. v1 also wrote display unit None and precision 2, which overrode the table's
 * number format; v2 removes them so the column follows the table again.
 */
export function fieldFormattingRevert(key: string): VizChanges {
  return {
    [fieldPath(key, 'applyHeader')]: false,
    [fieldPath(key, 'applyValues')]: false,
    [fieldPath(key, 'applyTotals')]: false,
    [fieldPath(key, 'backgroundColor')]: FIELD_DEFAULTS.backgroundColor,
    [fieldPath(key, 'style.color')]: FIELD_DEFAULTS.color,
    [fieldPath(key, 'align')]: FIELD_DEFAULTS.align,
    [fieldPath(key, 'displayUnit')]: undefined,
    [fieldPath(key, 'precision')]: undefined
  };
}

// Conditional formatting

export type FormattingType = 'backgroundColor' | 'color' | 'dataBar' | 'icon';

export const conditionalPath = (key: string, type?: FormattingType) => `conditionalFormatting.${key}${type ? `.${type}` : ''}`;

const bound = (color: string) => ({ enabled: true, type: 'default', color });

/** v1 `ColorFormatSetting` defaults: a scale from the column's min to max, on its own field. */
export function defaultColorFormatting(column: ColumnChoice): JsonObject {
  return {
    enabled: true,
    formatType: 'scale',
    applyTo: 'values_only',
    summarization: column.functionClass,
    baseOnField: column.field,
    scale: { min: bound('#d2f4ff'), center: { ...bound('#e5ff85'), enabled: false }, max: bound('#2d95ff'), default: { formattingType: 'as_zero', specificColor: '#d2f4ff' } },
    rules: { colorRules: [] }
  };
}

/** v1 `DataBarSetting` defaults. */
export function defaultDataBar(): JsonObject {
  const end = { enabled: true, type: 'default', value: '', color: '' };
  return { enabled: true, min: end, max: end, direction: 'left', axisColor: '#E6E6E600', negativeColor: '#d8bc71', positiveColor: '#6289d2' };
}

/** v1 `IconFormatSetting`'s styles: icons for percent bands of the column's range. */
const ICON_STYLE_ICONS: Readonly<Record<string, readonly string[]>> = {
  default: ['🔴', '🔶', '🟢'],
  style_1: ['❌', '⚠️', '✅'],
  style_2: ['🔴', '🟡', '🟢'],
  style_3: ['⚫', '🔴', '🟡', '🟢'],
  style_4: ['⬛', '🟥', '🟨', '🟩'],
  style_5: ['⬇️', '➡️', '⬆️']
};

export const ICON_STYLES: readonly SettingOption[] = Object.entries(ICON_STYLE_ICONS).map(([value, icons]) => ({ label: icons.join(' '), value }));

/** A style's rules: equal percent bands, `>=` the lower bound and `<` the upper one, `<=` for the last. */
export function iconStyleRules(style: string): JsonObject[] {
  const icons = ICON_STYLE_ICONS[style] ?? ICON_STYLE_ICONS['default'] ?? [];
  const step = 100 / icons.length;
  return icons.map((icon, index) => ({
    id: `${style}_${index}`,
    firstCondition: { conditionType: 'greater_than_or_equal', value: String(Math.round(step * index)), valueType: 'percentage' },
    secondCondition: { conditionType: index === icons.length - 1 ? 'less_than_or_equal' : 'less_than', value: String(Math.round(step * (index + 1))), valueType: 'percentage' },
    value: icon
  }));
}

export function defaultIconFormatting(column: ColumnChoice): JsonObject {
  return {
    enabled: true,
    formatType: 'rules',
    applyTo: 'values_only',
    summarization: column.functionClass,
    baseOnField: column.field,
    layout: 'left',
    align: 'center',
    style: 'default',
    rules: { iconRules: iconStyleRules('default') }
  };
}

export function defaultFormatting(type: FormattingType, column: ColumnChoice): JsonObject {
  if (type === 'dataBar') return defaultDataBar();
  return type === 'icon' ? defaultIconFormatting(column) : defaultColorFormatting(column);
}

// The field a formatting is based on

/** A field to base a formatting on, by its `fieldKeyOf`. */
export interface BaseFieldChoice extends SettingOption {
  /** The title of its table. */
  readonly table: string;
  readonly field: JsonObject;
}

/** What the "Apply to", "Based on field" and "Summarization" of a column's formatting are picked from. */
export interface FormattingBase {
  readonly column: ColumnChoice;
  /** Whether the table's query groups; one that lists rows can't summarize. */
  readonly grouped: boolean;
  /** The tables of the field tree, which shows one database at a time: not always the chart's. */
  readonly tables: readonly TableNode[];
  /** The columns whose tables the query can read; every table when left out. */
  readonly usedBy?: readonly ColumnChoice[];
  /** Whether the table can have a total row, for a formatting to apply to. */
  readonly totals?: boolean;
}

/** Whether a formatting can read `field`: a field value needs a text, and a scale of listed rows a number. */
function canBaseOn(formatType: string, field: unknown, grouped: boolean): boolean {
  const type = asString(asRecord(field)['field_type'] ?? asRecord(field)['fieldType']);
  if (fieldKeyOf(field) === '' || summarizationsOf(formatType, field, grouped).length === 0) return false;
  if (formatType === 'fieldValue') return isTextType(type);
  return formatType !== 'scale' || grouped || isNumberType(type);
}

/**
 * The fields a formatting can be based on (v1 `databaseOptions`): of the tables of the `usedBy` columns only, when
 * given, since a flatten table queries the field beside them; else of every table.
 */
export function baseFieldChoices(tables: readonly TableNode[], formatType: string, grouped: boolean, usedBy?: readonly ColumnChoice[]): BaseFieldChoice[] {
  const used = usedBy && new Set(usedBy.map(column => tableKeyOf(column.field)));
  const choiceOf = (table: string, path: string, { title, dropped: { field } }: FieldNode): BaseFieldChoice[] =>
    canBaseOn(formatType, field, grouped) && (!used || used.has(tableKeyOf(field))) ? [{ label: `${path}.${title}`, value: fieldKeyOf(field), table, field }] : [];
  return tables.flatMap(table =>
    table.items.flatMap(item => (item.kind === 'field' ? choiceOf(table.title, table.title, item) : item.fields.flatMap(inner => choiceOf(table.title, `${table.title}.${item.title}`, inner))))
  );
}

/**
 * The fields the "Based on field" of `config` lists. Its own field comes first when the field tree does not have it, as
 * for one of another database, so that it shows by its name.
 */
export function offeredFields(config: JsonObject, { tables, grouped, usedBy }: FormattingBase): BaseFieldChoice[] {
  const choices = baseFieldChoices(tables, asString(config['formatType']), grouped, usedBy);
  const field = asRecord(config['baseOnField']);
  const key = fieldKeyOf(field);
  if (key === '' || choices.some(choice => choice.value === key)) return choices;
  const table = tableNameOf(field);
  return [{ label: `${table}.${asString(field['field_name'] ?? field['fieldName'])}`, value: key, table, field }, ...choices];
}

/** The choices under their tables, as v1's dropdown listed them. */
export function baseFieldGroups(choices: readonly BaseFieldChoice[]): SettingOptionGroup[] {
  return Object.entries(groupBy(choices, choice => choice.table)).map(([label, fields]) => ({ label, options: fields.map(({ label: name, value }) => ({ label: name, value })) }));
}

const SUMMARIZATION_LABELS: Readonly<Record<string, string>> = {
  sum: AggregationType.Sum,
  avg: AggregationType.Average,
  min: AggregationType.Minimum,
  max: AggregationType.Maximum,
  count: AggregationType.CountAll,
  count_distinct: AggregationType.CountDistinct,
  first: AggregationType.First,
  last: AggregationType.Last,
  select_expression: AggregationType.Expression
};

/** The functions to read the field with, none for a table that lists rows. */
export function summarizationOptions(formatType: string, field: unknown, grouped: boolean): SettingOption[] {
  return grouped ? summarizationsOf(formatType, field, grouped).map(value => ({ label: SUMMARIZATION_LABELS[value] ?? value, value })) : [];
}

export function defaultSummarization(formatType: string, field: unknown, grouped: boolean): string {
  return asString(summarizationsOf(formatType, field, grouped)[0]);
}

const functionOf = (column: ColumnChoice): JsonObject => ({ class_name: column.functionClass, field: column.field });

/** The Summarization of a formatting; none where it changes nothing: in listed rows, or where a plain column's cell is read as it is. */
export function summarizationSetting(config: JsonObject, { column, grouped }: FormattingBase): { value: string; options: SettingOption[] } | undefined {
  if (NOT_AGGREGATE.has(column.functionClass) && readsOwnCell(config, functionOf(column))) return undefined;
  const options = summarizationOptions(asString(config['formatType']), config['baseOnField'], grouped);
  return options.length > 0 ? { value: summarizationOf(config, grouped, functionOf(column)), options } : undefined;
}

/** v1 `selectBaseField`: another field starts from its default summarization. */
export function withBaseField(config: JsonObject, field: JsonObject | undefined, grouped: boolean): JsonObject {
  return { ...config, baseOnField: field, summarization: defaultSummarization(asString(config['formatType']), field, grouped) };
}

/**
 * The field to start from: the column's own when it suits the format, else a number of the same table first. Never one
 * of another database, which the field tree may show: that has to be picked.
 */
function startField(formatType: string, { column, tables, grouped, usedBy }: FormattingBase): JsonObject | undefined {
  const byValue = formatType === 'fieldValue';
  if ((byValue || column.numeric) && canBaseOn(formatType, column.field, grouped)) return column.field;
  const fields = baseFieldChoices(tables, formatType, grouped, usedBy)
    .map(choice => choice.field)
    .filter(field => databaseOf(field) === databaseOf(column.field));
  const inTable = (field: JsonObject) => tableKeyOf(field) === tableKeyOf(column.field);
  const ordered = [...fields.filter(inTable), ...fields.filter(field => !inTable(field))];
  return (byValue ? undefined : ordered.find(field => isNumberType(asString(field['field_type'])))) ?? ordered[0];
}

/** Whether the field tree shows a field's database without the field: it was removed, or renamed. */
function isMissing(field: unknown, tables: readonly TableNode[]): boolean {
  const fields = tables.flatMap(table => table.items.flatMap(item => (item.kind === 'field' ? [item] : item.fields))).map(node => node.dropped.field);
  return fields.some(shown => databaseOf(shown) === databaseOf(field)) && !fields.some(shown => isSameField(shown, field));
}

/**
 * Whether the query can read the field a formatting is based on: the column's own, or one of a table it uses. v1 let a
 * flatten table take any table's field, which its query leaves out. The field tree can't tell for another database's.
 */
export function isUsableBase(config: JsonObject, { column, grouped, tables, usedBy }: FormattingBase): boolean {
  const field = config['baseOnField'];
  if (!canBaseOn(asString(config['formatType']), field, grouped)) return false;
  if (isSameField(field, column.field)) return true;
  if (usedBy && !usedBy.some(used => tableKeyOf(used.field) === tableKeyOf(field))) return false;
  return !isMissing(field, tables);
}

/** Another "Format by": the field and its summarization stay while the format can use them. */
export function withFormatType(config: JsonObject, formatType: string, base: FormattingBase): JsonObject {
  const next: JsonObject = { ...config, formatType };
  if (!isUsableBase(next, base)) return withBaseField(next, startField(formatType, base), base.grouped);
  return { ...next, summarization: summarizationOf(next, base.grouped, functionOf(base.column)) };
}

/** The formatting a dialog opens with for a column that has none: by its own numbers, else by another field's. */
export function initialFormatting(type: FormattingType, base: FormattingBase): JsonObject {
  const config = defaultFormatting(type, base.column);
  if (type === 'dataBar' || base.column.numeric) return config;
  const field = startField(asString(config['formatType']), base);
  return field ? withBaseField(config, field, base.grouped) : config;
}

/**
 * What a dialog saves: the summarization it shows, where a stored one no longer suits the query; and the values to
 * apply to, where a table without a total row holds "Totals only" from a pivot table and shows no "Apply to".
 */
export function savedFormatting(config: JsonObject, { column, grouped, totals }: FormattingBase): JsonObject {
  const applied = !totals && config['applyTo'] === 'totals_only' ? { ...config, applyTo: 'values_only' } : config;
  if (readsOwnCell(applied, functionOf(column))) return applied;
  return { ...applied, summarization: summarizationOf(applied, grouped, functionOf(column)) };
}

export function formattingOf(viz: VizOptions, key: string, type: FormattingType): JsonObject | undefined {
  const value: unknown = get(viz, conditionalPath(key, type));
  return isRecord(value) ? value : undefined;
}

/**
 * v1 `ConditionalFormattingTab` toggles: turning one on starts from its defaults, turning it off keeps its settings.
 * v1 reset a data bar to its defaults each time it was turned on; v2 keeps what was set.
 */
export function formattingToggle(viz: VizOptions, column: ColumnChoice, type: FormattingType, enabled: boolean): VizChanges {
  const stored = formattingOf(viz, column.value, type);
  const changes: VizChanges = enabled && !stored ? { [conditionalPath(column.value, type)]: defaultFormatting(type, column) } : { [`${conditionalPath(column.value, type)}.enabled`]: enabled };
  return { ...changes, [`${conditionalPath(column.value)}.label`]: column.name };
}

/** Saving the dialog: the whole formatting, on (v1 `handleSaveSetting`). */
export function formattingSave(column: ColumnChoice, type: FormattingType, config: JsonObject): VizChanges {
  return { [conditionalPath(column.value, type)]: { ...config, enabled: true }, [`${conditionalPath(column.value)}.label`]: column.name };
}

/** v1 `RulePanel`'s new rule. */
export function newRule(id: string, value: string): JsonObject {
  return {
    id,
    firstCondition: { conditionType: 'greater_than_or_equal', value: '0', valueType: 'number' },
    secondCondition: { conditionType: 'less_than', value: '0', valueType: 'number' },
    value
  };
}

const isNumeric = (value: unknown) => {
  const text = asString(value, String(value ?? '')).trim();
  return text !== '' && Number.isFinite(Number(text));
};

/** v1 `RuleUtils` validation: numbers where a rule compares, percents within 0–100; blank needs nothing. */
export function invalidRules(rules: readonly unknown[]): number[] {
  return rules.flatMap((item, index) => {
    const rule = asRecord(item);
    const first = asRecord(rule['firstCondition']);
    if (first['conditionType'] === 'blank') return [];
    const conditions = first['conditionType'] === 'is' ? [first] : [first, asRecord(rule['secondCondition'])];
    const valid = conditions.every(condition => {
      if (!isNumeric(condition['value'])) return false;
      const value = Number(condition['value']);
      return first['valueType'] !== 'percentage' || (value >= 0 && value <= 100);
    });
    return valid ? [] : [index];
  });
}

/** Custom scale or data bar bounds must be numbers. */
export function invalidBounds(config: JsonObject, names: readonly string[]): string[] {
  return names.filter(name => {
    const end = asRecord(config[name]);
    return end['type'] === 'custom' && !isNumeric(end['value']);
  });
}

/** The dialog's draft with one value changed, the draft left as it was. */
export function withValue(config: JsonObject, path: string, value: unknown): JsonObject {
  return set(cloneDeep(config), path, value);
}
