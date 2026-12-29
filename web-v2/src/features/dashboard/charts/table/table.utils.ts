import type { CSSProperties, HTMLAttributes, MouseEvent } from 'react';
import type { TableColumnsType } from 'antd';
import type { SorterResult } from 'antd/es/table/interface';
import { asArray, asRecord, asString, getPath, isRecord, type JsonObject } from '@/core/json/json';
import type { TableSort } from '@/core/query/tableSort';
import type { JsonTableResponse, TableHeader } from '@/core/query/VisualizationResponse';
import type { VizOptions } from '@/core/query/vizOptions';
import type { DecorateColumn } from './columnDecorations';
import type { ColumnResize } from './ColumnResizer';
import type { ColumnWidths } from './useColumnWidths';
import { createNumberFormat, DisplayUnit } from '../numberFormat';
import { isPivotTableSetting, pivotColumnsOf } from '@/core/query/pivotQuery';
import { columnOfLabel, isCollapseTableSetting } from './collapseTable.utils';
import { leafHeaders, pivotHeaderColumnOf } from './pivotTable.utils';

/** Formats a number cell. */
export type CellNumberFormat = (value: number) => string;

/**
 * The table's number format from its viz options (v1 `TableController.getBodyFormatter` without per-field formatting):
 * the general display unit (none by default), precision, decimal point and thousand separator.
 */
export function tableNumberFormat(options: VizOptions): CellNumberFormat {
  const table = options.plotOptions as { table?: { dataLabels?: { displayUnit?: string } } } | undefined;
  return createNumberFormat({
    displayUnit: table?.table?.dataLabels?.displayUnit ?? DisplayUnit.None,
    precision: typeof options.precision === 'number' ? options.precision : undefined,
    decimalPoint: typeof options.decimalPoint === 'string' ? options.decimalPoint : undefined,
    thousandSep: typeof options.thousandSep === 'string' ? options.thousandSep : undefined
  });
}

/**
 * A cell's text (v1 `getBodyFormatter`): `--` when empty, numbers formatted unless the column is text or a group by,
 * anything that isn't a number as is.
 */
export function tableCellText(value: unknown, header: Pick<TableHeader, 'isTextLeft' | 'isGroupBy'>, format: CellNumberFormat): string {
  if (value === null || value === undefined) return '--';
  if (header.isTextLeft || header.isGroupBy) return String(value);
  const number = typeof value === 'number' ? value : Number(value);
  return typeof value === 'boolean' || value === '' || Number.isNaN(number) ? String(value) : format(number);
}

/** A record with a React key; the record's own keys are header keys from the server, so the key sits beside it. */
export interface TableRow {
  key: string;
  record: JsonObject;
  /** A collapse or pivot table's next group, shown when the row is expanded. */
  children?: TableRow[];
  /** A pivot table row's value and its parents' (from the top), which query the rows under it. */
  path?: readonly string[];
  /** How many rows a collapse or pivot table's row is under. */
  depth?: number;
}

/** The table cell a menu opens on. */
export interface TableCellTarget {
  /** As the server sent it, without the column's formatting. */
  readonly value: string;
  /** The query column it is a value of; empty when none is known. */
  readonly column: JsonObject;
}

export type OnCellMenu = (cell: TableCellTarget, position: { x: number; y: number }) => void;

/** Gives a cell its full text, for its tooltip (`TooltipCell`). */
function titled(title: string): HTMLAttributes<HTMLElement> {
  return { 'data-title': title } as HTMLAttributes<HTMLElement>;
}

/** Whether a header's column sorts the table; every one by default. */
export type SortableHeader = (header: TableHeader) => boolean;

const ALL_SORTABLE: SortableHeader = () => true;

/** Opens the cell's menu in place of the card's, which takes the right clicks nothing inside it took. */
function cellMenuHandler(targetOf: () => TableCellTarget, onCellMenu: OnCellMenu) {
  return (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onCellMenu(targetOf(), { x: event.clientX, y: event.clientY });
  };
}

/** The variable with a leaf column's width. Header keys are indexes or hashes, which a variable's name can hold. */
const columnVar = (key: string) => `--ft-column-${key}`;
const TABLE_WIDTH_VAR = '--ft-table-width';

/** A pinned cell's color goes in a variable, which `FlattenTable.css` lays over an opaque backdrop. */
function pinnedCellStyle(style: CSSProperties | undefined): CSSProperties | undefined {
  if (!style?.backgroundColor) return style;
  const { backgroundColor, ...others } = style;
  return { ...others, '--ft-cell-bg': backgroundColor } as CSSProperties;
}

export interface ColumnsInput {
  readonly headers: readonly TableHeader[];
  readonly sort?: TableSort;
  readonly format?: CellNumberFormat;
  readonly decorate?: DecorateColumn;
  readonly sortable?: SortableHeader;
  /** The query column of each cell, for `onCellMenu`. */
  readonly cellColumnOf?: CellColumnOf;
  /** A right click on a cell with a value; without it, and on a cell without one, the event goes on to the card. */
  readonly onCellMenu?: OnCellMenu;
  /** The leaf columns have widths of their own, which they read from `columnWidthVars`. */
  readonly resized?: boolean;
  /** Puts a handle on each leaf header that drags its width; without it the columns can't be resized. */
  readonly resize?: ColumnResize;
  /** Keeps the first column in place while the others scroll, when it groups the rows. */
  readonly pinFirst?: boolean;
  /** What the keys of groups without one start with. */
  readonly groupKey?: string;
}

/**
 * Header tree → antd columns; leaves read the record cell under the header's key. Numbers align right, as in v1
 * (headers align by the table's options). Sortable leaves sort on the server; `sort` marks the sorted one. Each cell
 * carries its full text for its tooltip. Groups (a pivot table's columns across) have no key of their own, so they are
 * keyed by their place.
 */
export function toColumns(input: ColumnsInput): TableColumnsType<TableRow> {
  const { headers, sort, format = String, decorate, sortable = ALL_SORTABLE, cellColumnOf: columnOf, onCellMenu, resized, resize, pinFirst = false, groupKey = 'group' } = input;
  return headers.map((header, index) => {
    if (header.children.length > 0) {
      const key = header.key || `${groupKey}-${index}`;
      return { key, title: header.label, onHeaderCell: () => titled(header.label), children: toColumns({ ...input, headers: header.children, pinFirst: pinFirst && index === 0, groupKey: key }) };
    }
    const decoration = decorate?.(header);
    const cellFormat = decoration?.format ?? format;
    const sorter = sortable(header);
    const pinned = pinFirst && index === 0 && header.isGroupBy;
    return {
      key: header.key,
      title: header.label,
      dataIndex: ['record', header.key],
      align: header.isTextLeft ? 'left' : 'right',
      fixed: pinned ? 'start' : undefined,
      ellipsis: { showTitle: false },
      width: resized ? `var(${columnVar(header.key)})` : undefined,
      onHeaderCell: () => ({ ...titled(header.label), style: decoration?.headerStyle, ...(resize && { resizer: { ...resize, columnKey: header.key } }) }),
      onCell: (row: TableRow) => {
        const value = row.record[header.key];
        const style = decoration?.cellStyle?.(value, row.record);
        const hasMenu = onCellMenu && value !== null && value !== undefined;
        return {
          ...titled(tableCellText(value, header, cellFormat)),
          style: pinned ? pinnedCellStyle(style) : style,
          ...(hasMenu && { onContextMenu: cellMenuHandler(() => ({ value: String(value), column: columnOf?.(header, row.depth ?? 0) ?? {} }), onCellMenu) })
        };
      },
      sorter,
      sortOrder: sorter && sort?.column === header.label ? (sort.direction === 'ASC' ? 'ascend' : 'descend') : null,
      render: (value: unknown, row: TableRow) => {
        const text = tableCellText(value, header, cellFormat);
        return decoration?.render ? decoration.render(value, text, row.record) : text;
      }
    };
  });
}

/** v1 `CustomTable.DEFAULT_COLUMN_WIDTH`: columns share the card, but none gets narrower; past that the table scrolls. */
const MIN_COLUMN_WIDTH = 150;

/**
 * The widths of a resized table's columns and of the table, as variables for its root: a width can then change without
 * antd's table rendering its cells again.
 */
export function columnWidthVars(headers: readonly TableHeader[], widths: ColumnWidths): Record<string, string> {
  if (widths.size === 0) return {};
  const columns = leafHeaders(headers).map(({ key }) => ({ key, width: widths.get(key) ?? MIN_COLUMN_WIDTH }));
  const total = columns.reduce((sum, { width }) => sum + width, 0);
  return { ...Object.fromEntries(columns.map(({ key, width }) => [columnVar(key), `${width}px`])), [TABLE_WIDTH_VAR]: `${total}px` };
}

/** antd's `scroll`: as wide as the resized columns, else as a wide table's content, else with room for every column. */
export function tableScroll(headers: readonly TableHeader[], wide: boolean, resized: boolean): { x: number | string } {
  if (resized) return { x: `var(${TABLE_WIDTH_VAR})` };
  return { x: wide ? 'max-content' : leafHeaders(headers).length * MIN_COLUMN_WIDTH };
}

/** antd's sorter → the sort to query with; none when the column went back to unsorted. */
export function toTableSort(sorter: SorterResult<TableRow> | SorterResult<TableRow>[]): TableSort | undefined {
  const single = Array.isArray(sorter) ? sorter[0] : sorter;
  const title = single?.column?.title;
  if (!single?.order || typeof title !== 'string') return undefined;
  return { column: title, direction: single.order === 'ascend' ? 'ASC' : 'DESC' };
}

/** Rows have no id; their position in the whole table is enough for React. */
export function toRows(records: readonly JsonObject[], from: number): TableRow[] {
  return records.map((record, index) => ({ key: String(from + index), record }));
}

/** The query column a header shows, and the name its formatting is keyed by. */
export interface HeaderColumn {
  readonly name: string;
  readonly column: JsonObject;
}

export type HeaderColumnOf = (header: TableHeader) => HeaderColumn;

const functionClassOf = (column: unknown) => asString(getPath(column, ['function', 'class_name']));
const isGroupColumn = (column: unknown) => functionClassOf(column) === 'group';

/** The server's aggregate functions (`Function.isAggregateFunc`). */
const AGGREGATES = new Set(['min', 'max', 'sum', 'count', 'count_distinct', 'avg', 'first', 'last', 'count_all', 'select_expr', 'select_expression', 'metric']);

/**
 * A flatten table's columns in the order the server returns them, which its header keys count by. With a group by it
 * puts the group by columns first, then the aggregates, and leaves out the others (`select`).
 */
function returnedColumnsOf(columns: readonly unknown[]): readonly unknown[] {
  if (!columns.some(isGroupColumn)) return columns;
  return [...columns.filter(isGroupColumn), ...columns.filter(column => AGGREGATES.has(functionClassOf(column)))];
}

/**
 * The query column of each header: by position in a flatten table, whose header keys are indexes into the columns the
 * server returned (`returnedColumnsOf`); by name in a collapse or pivot table, whose keys are hashes and whose labels
 * can read `<name> by ...`.
 */
export function headerColumnOf(setting: JsonObject): HeaderColumnOf {
  if (isPivotTableSetting(setting)) return pivotHeaderColumnOf(setting);
  const columns = asArray(setting['columns']);
  if (!isCollapseTableSetting(setting)) {
    const returned = returnedColumnsOf(columns);
    return header => ({ name: header.label, column: asRecord(returned[Number(header.key)]) });
  }
  return header => {
    const column = columnOfLabel(columns, header.label);
    return column ? { name: asString(column['name']), column } : { name: header.label, column: {} };
  };
}

/** The query column a cell's value is of, by its header and its row's depth. */
export type CellColumnOf = (header: TableHeader, depth: number) => JsonObject;

/** The row groups, from the top, that a collapse or pivot table shows under its one group header. */
function rowGroupsOf(setting: JsonObject): JsonObject[] | undefined {
  if (isPivotTableSetting(setting)) return pivotColumnsOf(setting, 'rows');
  if (!isCollapseTableSetting(setting)) return undefined;
  return asArray(setting['columns']).filter(isRecord).filter(isGroupColumn);
}

/** The header's column (`headerColumnOf`), or under a collapse or pivot table's group header the row group at the row's depth. */
export function cellColumnOf(setting: JsonObject): CellColumnOf {
  const columnOf = headerColumnOf(setting);
  const rowGroups = rowGroupsOf(setting);
  return (header, depth) => (rowGroups && header.isGroupBy ? (rowGroups[depth] ?? {}) : columnOf(header).column);
}

/** v1 `enablePagination`: no footer for a table that shows all of its 20 rows or less. */
export function hasPages(response: Pick<JsonTableResponse, 'total' | 'records'>): boolean {
  return response.total !== response.records.length || response.total > 20;
}

/** The offset of the last page's first row; 0 for an empty table or a page size that is not positive. */
export function lastPageStart(total: number, size: number): number {
  if (total <= 0 || size <= 0) return 0;
  return Math.floor((total - 1) / size) * size;
}

/**
 * Whether the footer lists `page`: v1's `b-pagination` (`limit` 3, no ellipsis) shows the current page with its
 * neighbours, the first or last three pages at either end, and nothing else.
 */
export function isPageListed(page: number, current: number, lastPage: number): boolean {
  const start = Math.max(1, Math.min(current - 1, lastPage - 2));
  return page >= start && page <= start + 2;
}
