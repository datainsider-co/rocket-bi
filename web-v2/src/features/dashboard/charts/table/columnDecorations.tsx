import type { CSSProperties, ReactNode } from 'react';
import { asRecord, asString, type JsonObject } from '@/core/json/json';
import type { MinMaxValue, TableHeader } from '@/core/query/VisualizationResponse';
import { vizKey, type VizOptions } from '@/core/query/vizOptions';
import type { CellNumberFormat, HeaderColumnOf } from './table.utils';
import { TableCellContent, type CellIcon } from './TableCellContent';
import type { FormatterOf } from './formatterHeaders.utils';
import {
  columnRangeOf,
  conditionalFormattingOf,
  dataBarOf,
  fieldCellStyle,
  fieldFormattingOf,
  fieldNumberFormat,
  formatterCell,
  ownCellFormatting,
  valueFormattingOf,
  type CellFormattingType,
  type ColumnRange
} from './tableFormatting.utils';

/** How one column looks beyond the table's style: its number format, header, cell and total styles, data bar and icon. */
export interface ColumnDecoration {
  format: CellNumberFormat;
  headerStyle?: CSSProperties;
  /** The column's cell in a pivot table's total row. */
  totalStyle?: CSSProperties;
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

/** How v1 ends the `formatter_key` of each formatting's hidden column, after the column's `vizKey`. */
const FORMATTER_SUFFIXES: Readonly<Record<CellFormattingType, string>> = { backgroundColor: 'background', color: 'color', icon: 'icon' };

/** A formatting with the value it reads for a cell, and that value's range. */
interface CellCondition {
  config: JsonObject;
  valueOf: (value: unknown, record: JsonObject) => unknown;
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
    const conditionOf = (type: CellFormattingType): CellCondition | undefined => {
      const config = valueFormattingOf(conditional, type);
      const ownConfig = ownCellFormatting(conditional, type, queried['field']);
      const ownCondition = ownConfig && { config: ownConfig, valueOf: (value: unknown) => value, range };
      if (ownConfig && ownConfig['summarization'] === queried['class_name']) return ownCondition;
      const key = `${vizKey(name)}_${FORMATTER_SUFFIXES[type]}`;
      const formatter = config && formatterOf?.(header, key);
      if (!formatter) return ownCondition;
      const formatterName = asString(formatters.map(asRecord).find(item => item['formatter_key'] === key)?.['name']);
      return { config, valueOf: (_value, record) => record[formatter.key], range: columnRangeOf(minMaxValues, formatterName) };
    };

    const background = conditionOf('backgroundColor');
    const color = conditionOf('color');
    const icon = conditionOf('icon');
    const dataBar = asRecord(conditional?.['dataBar']);
    const valueStyle = fieldCellStyle(own, 'values');
    const hasCellStyle = valueStyle || background || color;
    const hasContent = icon || dataBar['enabled'] === true;
    return {
      format: fieldNumberFormat(options, name),
      headerStyle: fieldCellStyle(own, 'header'),
      totalStyle: fieldCellStyle(own, 'totals'),
      ...(hasCellStyle && {
        cellStyle: (value: unknown, record: JsonObject) => {
          const backgroundColor = background && formatterCell(background.config, 'color', background.valueOf(value, record), background.range);
          const textColor = color && formatterCell(color.config, 'color', color.valueOf(value, record), color.range);
          return { ...valueStyle, ...(backgroundColor && { backgroundColor }), ...(textColor && { color: textColor }) };
        }
      }),
      ...(hasContent && {
        render: (value: unknown, text: string, record: JsonObject) => (
          <TableCellContent text={text} bar={dataBarOf(value, dataBar, range)} icon={icon && cellIconOf(icon, value, record)} />
        )
      })
    };
  };
}

/** The cell's icon with its place beside the text: a rule's, or the image a field value names (v1 `IconFieldValueFormatter`). */
function cellIconOf({ config, valueOf, range }: CellCondition, value: unknown, record: JsonObject): CellIcon | undefined {
  const icon = formatterCell(config, 'icon', valueOf(value, record), range);
  if (!icon) return undefined;
  return {
    icon: config['formatType'] === 'fieldValue' ? <img className="size-[1em]" src={icon} alt="" /> : icon,
    layout: asString(config['layout'], 'left'),
    align: asString(config['align'], 'center')
  };
}
