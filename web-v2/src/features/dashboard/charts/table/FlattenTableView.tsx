import { useCallback, useMemo } from 'react';
import { DoubleLeftOutlined, DoubleRightOutlined } from '@ant-design/icons';
import { Select, Table, type TablePaginationConfig, type TableProps } from 'antd';
import type { Paging } from '@/core/query/QueryRequest';
import type { TableSort } from '@/core/query/tableSort';
import type { JsonTableResponse } from '@/core/query/VisualizationResponse';
import { GRID_NO_DRAG_CLASS } from '../../grid/DashboardGridView';
import { collapseRowClassName, shownRowIndexes } from './collapseTable.utils';
import type { DecorateColumn } from './columnDecorations';
import { CollapseToggle } from './CollapseToggle';
import { PageEdgeItem } from './PageEdgeItem';
import { leafHeaders } from './pivotTable.utils';
import { TABLE_COMPONENTS } from './tableComponents';
import type { TableLook } from './tableStyle.utils';
import { TableTooltipContext } from './TableTooltipContext';
import { TableTotalRow, type TableTotals } from './TableTotalRow';
import { columnWidthVars, hasPages, isPageListed, lastPageStart, tableScroll, toColumns, toRows, toTableSort, type CellColumnOf, type CellNumberFormat, type OnCellMenu, type SortableHeader, type TableRow } from './table.utils';
import { useColumnWidths } from './useColumnWidths';
import './FlattenTable.css';

/** A collapse or pivot table's rows with their groups below them, and the ones expanded (`useRowExpansion`). */
export interface RowCollapse {
  rows: readonly TableRow[];
  expandedKeys: readonly string[];
  onToggle: (row: TableRow) => void;
}

export interface FlattenTableViewProps {
  title?: string;
  subtitle?: string;
  response: JsonTableResponse;
  paging: Paging;
  /** Rows under a row are loading; the page's own load is the widget's veil. */
  loading?: boolean;
  onPageChange: (paging: Paging) => void;
  sort?: TableSort;
  onSortChange: (sort: TableSort | undefined) => void;
  numberFormat: CellNumberFormat;
  /** The table's colors, fonts, grid and tooltip from its options. */
  look: TableLook;
  /** Each column's own formatting (`columnDecorationsOf`). */
  decorate?: DecorateColumn;
  /** Rows that expand into their groups, for a collapse or pivot table. */
  collapse?: RowCollapse;
  /** The headers that sort the table; every one by default. */
  sortable?: SortableHeader;
  /** The query column of each cell, for `onCellMenu`. */
  cellColumnOf?: CellColumnOf;
  /** Opens a cell's menu; without it a right click goes on to the card. */
  onCellMenu?: OnCellMenu;
  /** A pivot table's total row. */
  totals?: TableTotals;
  /** False for a table of one row, which has no pages. */
  paged?: boolean;
  /** Columns as wide as their content, scrolling across (a pivot table's many columns), instead of fitting the card. */
  wide?: boolean;
  /** Keeps the first of several columns in place while the others scroll, when it groups the rows (a pivot table's row groups). */
  pinFirst?: boolean;
}

/** v1 `PaginationComponent.PER_PAGE_LIST_ITEMS`. */
const PAGE_SIZES = [10, 20, 30, 50, 100].map(value => ({ value, label: String(value) }));

const stripeOf = (_row: TableRow, index: number) => (index % 2 === 0 ? 'flatten-table__row--even' : 'flatten-table__row--odd');

/** antd's tree rows driven by the collapse table's expanded keys, with v1's toggle and 12px per level. */
function expandableOf(collapse: RowCollapse): TableProps<TableRow>['expandable'] {
  return {
    expandedRowKeys: [...collapse.expandedKeys],
    onExpand: (_expanded, row) => collapse.onToggle(row),
    indentSize: 12,
    expandIcon: ({ expanded, expandable, record, onExpand }) => <CollapseToggle expanded={expanded} expandable={expandable} onToggle={event => onExpand(record, event)} />
  };
}

/**
 * v1's footer (`Pagination.vue`): the row count, "Showing [n] entries" and three of the server's pages as pills between
 * first / previous and next / last. On a card of 400px or less only the previous, current and next page stay
 * (`FlattenTable.css`).
 */
function paginationOf(paging: Paging, total: number, onPageChange: (paging: Paging) => void): TablePaginationConfig {
  const current = Math.floor(paging.from / paging.size) + 1;
  const lastPage = Math.ceil(total / paging.size);
  return {
    size: 'small',
    current,
    pageSize: paging.size,
    total,
    showSizeChanger: false,
    showLessItems: true,
    showTotal: count => (
      <>
        <span className="flatten-table__total-rows">{count} rows</span>
        <span className="flatten-table__per-page">
          Showing
          <Select
            size="small"
            variant="borderless"
            aria-label="Rows per page"
            suffixIcon={null}
            popupMatchSelectWidth={false}
            value={paging.size}
            options={PAGE_SIZES}
            onChange={size => onPageChange({ from: 0, size })}
          />
          entries
        </span>
      </>
    ),
    itemRender: (page, type, element) => {
      // v1 lists three pages and no ellipsis: antd's first / last page and its jumps are left out.
      if (type === 'jump-prev' || type === 'jump-next') return null;
      if (type === 'page') return isPageListed(page, current, lastPage) ? element : null;
      if (type === 'prev') {
        return (
          <PageEdgeItem edge="first" icon={<DoubleLeftOutlined />} onJump={() => onPageChange({ from: 0, size: paging.size })}>
            {element}
          </PageEdgeItem>
        );
      }
      if (type === 'next') {
        return (
          <PageEdgeItem edge="last" icon={<DoubleRightOutlined />} onJump={() => onPageChange({ from: lastPageStart(total, paging.size), size: paging.size })}>
            {element}
          </PageEdgeItem>
        );
      }
      return element;
    },
    onChange: (page, size) => onPageChange({ from: (page - 1) * size, size })
  };
}

/**
 * Tables (v1 `DefaultTable`, `PivotTable`): title, rows of the current page with v1's number format, the row count,
 * server-side pages and sorting on one column, styled by the table's options, each column by its own formatting, each
 * cell with its full text on hover, each column as wide as the viewer drags it (in this view, not saved). A collapse or
 * pivot table's rows expand into their groups; a pivot table has a total row.
 */
export function FlattenTableView(props: FlattenTableViewProps) {
  const { title, subtitle, response, paging, loading, onPageChange, sort, onSortChange, numberFormat, look, decorate, collapse, sortable, cellColumnOf, onCellMenu, totals, paged = true, wide = false, pinFirst = false } = props;
  const { widths, resizing, onStart, onResize, onEnd } = useColumnWidths(response.headers);
  const resized = widths.size > 0;
  // Nothing scrolls under an only column, and antd half pins a table whose columns are all pinned.
  const pinned = pinFirst && leafHeaders(response.headers).length > 1;
  const columns = useMemo(
    () => toColumns({ headers: response.headers, sort, format: numberFormat, decorate, sortable, cellColumnOf, onCellMenu, resized, pinFirst: pinned, resize: { onStart, onResize, onEnd } }),
    [response.headers, sort, numberFormat, decorate, sortable, cellColumnOf, onCellMenu, resized, pinned, onStart, onResize, onEnd]
  );
  const scroll = useMemo(() => tableScroll(response.headers, wide, resized), [response.headers, wide, resized]);
  const flatRows = useMemo(() => toRows(response.records, paging.from), [response.records, paging.from]);
  const rows = collapse?.rows ?? flatRows;
  const expandedKeys = collapse?.expandedKeys;
  const renderTotals = useCallback(() => totals && <TableTotalRow totals={totals} />, [totals]);
  const rowClassName = useMemo(() => {
    if (!expandedKeys) return stripeOf;
    const shown = shownRowIndexes(rows, expandedKeys);
    return (row: TableRow) => collapseRowClassName(row.key, shown, expandedKeys);
  }, [rows, expandedKeys]);
  const style = useMemo(() => ({ ...look.vars, ...columnWidthVars(response.headers, widths) }), [look.vars, response.headers, widths]);
  // Kept as it is while a column is dragged: only the root's variables change, and no cell renders again.
  const table = useMemo(
    () => (
      <Table<TableRow>
        size="small"
        components={TABLE_COMPONENTS}
        rowClassName={rowClassName}
        columns={columns}
        dataSource={rows}
        loading={loading}
        expandable={collapse && expandableOf(collapse)}
        scroll={scroll}
        showSorterTooltip={false}
        summary={totals ? renderTotals : undefined}
        pagination={paged && hasPages(response) && paginationOf(paging, response.total, onPageChange)}
        onChange={(_pagination, _filters, sorter, { action }) => action === 'sort' && onSortChange(toTableSort(sorter))}
      />
    ),
    [rowClassName, columns, rows, loading, collapse, scroll, totals, renderTotals, paged, response, paging, onPageChange, onSortChange]
  );
  const classNames = ['flatten-table flex h-full flex-col', totals && 'flatten-table--totals', pinned && 'flatten-table--pinned', resized && 'flatten-table--resized', resizing && 'flatten-table--resizing'];

  return (
    <div className={classNames.filter(Boolean).join(' ')} style={style}>
      {(title || subtitle) && (
        <div className="flatten-table__header">
          {title && (
            <div className="flatten-table__title" style={look.title}>
              {title}
            </div>
          )}
          {subtitle && (
            <div className="flatten-table__subtitle" style={look.subtitle}>
              {subtitle}
            </div>
          )}
        </div>
      )}
      <div className={`flatten-table__body ${GRID_NO_DRAG_CLASS}`}>
        <TableTooltipContext value={look.tooltip}>{table}</TableTooltipContext>
      </div>
    </div>
  );
}
