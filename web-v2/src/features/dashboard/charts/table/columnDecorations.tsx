import type { CSSProperties, ReactNode } from 'react';
import { isEmpty, mapValues } from 'lodash-es';
import { asRecord, asString, type JsonObject } from '@/core/json/json';
import { formatterKeyOf, readsOwnCell, type FormatterType } from '@/core/chart-builder/formatterColumns';
import type { MinMaxValue, TableHeader } from '@/core/query/VisualizationResponse';
import type { VizOptions } from '@/core/query/vizOptions';
import type { CellNumberFormat, HeaderColumnOf } from './table.utils';
import { TableCellContent, type CellIcon } from './TableCellContent';
import type { FormatterOf } from './formatterHeaders.utils';
import {
  columnRangeOf,
  conditionalFormattingOf,
  dataBarOf,
  enabledFormattingOf,
  fieldCellStyle,
  fieldFormattingOf,
  fieldNumberFormat,
  formattingAppliesTo,
  formatterCell,
  ownCellFormatting,
  totalValueOf,
  type ColumnRange
} from './tableFormatting.utils';

/** How one column looks beyond the table's style: its number format, header, cell and total styles, data bar and icon. */
export interface ColumnDecoration {
  format: CellNumberFormat;
  headerStyle?: CSSProperties;
  /** The column's cell in a pivot table's total row. */
  totalStyle?: CSSProperties;
  /** The icon beside that total. */
  totalIcon?: CellIcon;
  /** `record` holds the row's other cells, the hidden formatter columns' included. */
  cellStyle?: (value: unknown, record: JsonObject) => CSSProperties | undefined;
  render?: (value: unknown, text: string, record: JsonObject) => ReactNode;
}

export type DecorateColumn = (header: TableHeader) => ColumnDecoration;

interface DecorationInput {
  options: VizOptions;
  /** The query column of a header (`headerColumnOf`). */
  columnOf: HeaderColumnOf;
  minMaxValues?: readonly MinMaxValue[];
  /** The query's hidden formatter columns (`setting.formatters`), which name their min and max. */
  formatters?: readonly unknown[];
  /** The formatter columns the server returned (`splitFormatterHeaders`). */
  formatterOf?: FormatterOf;
}

/** A formatting with the value it reads for a cell and for the column's total, and that value's range. */
interface Condition {
  config: JsonObject;
  valueOf: (value: unknown, record: JsonObject) => unknown;
  /** `null` for an empty total, `undefined` when the server sent none. */
  total: string | null | undefined;
  range: ColumnRange | undefined;
}

/** The decoration of each column from the table's field formatting and conditional formatting. */
export function columnDecorationsOf({ options, columnOf, minMaxValues, formatters = [], formatterOf }: DecorationInput): DecorateColumn {
  return header => {
    const { name, column } = columnOf(header);
    const queried = asRecord(column['function']);
    const range = columnRangeOf(minMaxValues, name);
    const own = fieldFormattingOf(options, name);
    const conditional = conditionalFormattingOf(options, name);

    // The formatter column wins unless the cell already is its value; a formatting on the own field can do without one.
    const conditionOf = (type: FormatterType): Condition | undefined => {
      const config = enabledFormattingOf(conditional, type);
      const ownConfig = ownCellFormatting(conditional, type, queried);
      const ownCondition = ownConfig && { config: ownConfig, valueOf: (value: unknown) => value, total: totalValueOf(header), range };
      // A group by column can hold `group` for a text, which only its count can color.
      const counted = queried['class_name'] === 'group' && ownConfig && !readsOwnCell(ownConfig, queried);
      if (ownConfig && ownConfig['summarization'] === queried['class_name'] && !counted) return ownCondition;
      const key = formatterKeyOf(name, type);
      const formatter = config && formatterOf?.(header, key);
      if (!formatter) return ownCondition;
      const formatterName = asString(formatters.map(asRecord).find(item => item['formatter_key'] === key)?.['name']);
      return { config, valueOf: (_value, record) => record[formatter.key], total: totalValueOf(formatter), range: columnRangeOf(minMaxValues, formatterName) };
    };

    const conditions = { background: conditionOf('backgroundColor'), color: conditionOf('color'), icon: conditionOf('icon') };
    const { background, color, icon } = mapValues(conditions, condition => (condition && formattingAppliesTo(condition.config, 'values') ? condition : undefined));
    // The row group's total cell holds the row's label, which v1 never formatted.
    const onTotal = mapValues(conditions, condition =>
      condition && !header.isGroupBy && condition.total !== undefined && formattingAppliesTo(condition.config, 'totals') ? condition : undefined
    );
    // An empty total is formatted as an empty cell, which its record leaves out; a rule would take null for 0.
    const readTotal = ({ total }: Condition) => total ?? undefined;
    const totalStyle = { ...fieldCellStyle(own, 'totals'), ...colorsOf(onTotal, readTotal) };
    const dataBar = asRecord(conditional?.['dataBar']);
    const valueStyle = fieldCellStyle(own, 'values');
    const hasCellStyle = valueStyle || background || color;
    const hasContent = icon || dataBar['enabled'] === true;
    return {
      format: fieldNumberFormat(options, name),
      headerStyle: fieldCellStyle(own, 'header'),
      totalStyle: isEmpty(totalStyle) ? undefined : totalStyle,
      totalIcon: onTotal.icon && cellIconOf(onTotal.icon, readTotal(onTotal.icon)),
      ...(hasCellStyle && {
        cellStyle: (value: unknown, record: JsonObject) => ({ ...valueStyle, ...colorsOf({ background, color }, condition => condition.valueOf(value, record)) })
      }),
      ...(hasContent && {
        render: (value: unknown, text: string, record: JsonObject) => (
          <TableCellContent text={text} bar={dataBarOf(value, dataBar, range)} icon={icon && cellIconOf(icon, icon.valueOf(value, record))} />
        )
      })
    };
  };
}

/** The colors of a cell or a total, by the value `read` finds for each formatting; they go over the field formatting's. */
function colorsOf({ background, color }: { background?: Condition; color?: Condition }, read: (condition: Condition) => unknown): CSSProperties {
  const backgroundColor = background && formatterCell(background.config, 'color', read(background), background.range);
  const textColor = color && formatterCell(color.config, 'color', read(color), color.range);
  return { ...(backgroundColor && { backgroundColor }), ...(textColor && { color: textColor }) };
}

/** The icon of a cell or a total with its place beside the text: a rule's, or the image a field value names (v1 `IconFieldValueFormatter`). */
function cellIconOf({ config, range }: Condition, value: unknown): CellIcon | undefined {
  const icon = formatterCell(config, 'icon', value, range);
  if (!icon) return undefined;
  return {
    icon: config['formatType'] === 'fieldValue' ? <img className="size-[1em]" src={icon} alt="" /> : icon,
    layout: asString(config['layout'], 'left'),
    align: asString(config['align'], 'center')
  };
}
