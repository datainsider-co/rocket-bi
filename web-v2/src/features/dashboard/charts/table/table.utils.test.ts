import type { HTMLAttributes, MouseEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import responses from '@/core/query/queryResponses.fixture.json';
import { visualizationResponseFromJson, type JsonTableResponse, type TableHeader } from '@/core/query/VisualizationResponse';
import type { VizOptions } from '@/core/query/vizOptions';
import { cellColumnOf, hasPages, headerColumnOf, tableCellText, tableNumberFormat, toColumns, toRows, toTableSort, lastPageStart, isPageListed, columnWidthVars, tableScroll, type CellColumnOf, type OnCellMenu, type TableRow } from './table.utils';

const response = visualizationResponseFromJson(responses.table_chart_setting) as JsonTableResponse;

describe('toColumns', () => {
  it('reads cells by header key and aligns numbers right', () => {
    expect(toColumns({ headers: response.headers })).toMatchObject([
      { key: '0', title: 'region', dataIndex: ['record', '0'], align: 'left', ellipsis: { showTitle: false }, sorter: true, sortOrder: null },
      { key: '1', title: 'country', dataIndex: ['record', '1'], align: 'left', ellipsis: { showTitle: false }, sorter: true, sortOrder: null },
      { key: '2', title: 'item_type', dataIndex: ['record', '2'], align: 'left', ellipsis: { showTitle: false }, sorter: true, sortOrder: null },
      { key: '3', title: 'total_revenue', dataIndex: ['record', '3'], align: 'right', ellipsis: { showTitle: false }, sorter: true, sortOrder: null }
    ]);
  });

  it('gives each cell its full text for its tooltip', () => {
    const [, , , revenue] = toColumns({ headers: response.headers, format: value => `$${value}` });
    const row = toRows(response.records, 0)[0];
    expect(revenue?.onHeaderCell?.({})).toEqual({ 'data-title': 'total_revenue' });
    const onCell = revenue && 'onCell' in revenue ? revenue.onCell : undefined;
    expect(row && onCell?.(row)).toEqual({ 'data-title': `$${String(row?.record['3'])}` });
  });

  it('nests grouped headers', () => {
    const leaf: TableHeader = { key: '1', label: 'Online', isGroupBy: false, isTextLeft: false, formatterKey: '', children: [] };
    const [column] = toColumns({ headers: [{ ...leaf, key: 'g', label: 'Channel', children: [leaf] }] });
    expect(column).toMatchObject({ key: 'g', title: 'Channel', children: [{ dataIndex: ['record', '1'], title: 'Online' }] });
  });

  it("keys a pivot table's groups, which have no key, by their place", () => {
    const leaf = (key: string): TableHeader => ({ key, label: 'total_revenue', isGroupBy: false, isTextLeft: false, formatterKey: '', children: [] });
    const group = (label: string, children: TableHeader[]): TableHeader => ({ ...leaf(''), label, children });
    const columns = toColumns({ headers: [group('Offline', [group('C', [leaf('a')])]), group('Online', [leaf('b')])] });
    expect(columns.map(column => column.key)).toEqual(['group-0', 'group-1']);
    expect(columns[0]).toMatchObject({ children: [{ key: 'group-0-0', children: [{ key: 'a' }] }] });
  });
});

describe('column widths', () => {
  const leaf = (key: string): TableHeader => ({ key, label: key, isGroupBy: false, isTextLeft: false, formatterKey: '', children: [] });
  const headers = [leaf('a'), { ...leaf(''), label: 'Online', children: [leaf('b'), leaf('c')] }];

  it('has the leaf columns read their widths from the variables once resized, and gives them a handle', () => {
    const resize = { onStart: vi.fn<() => void>(), onResize: vi.fn<(key: string, width: number) => void>(), onEnd: vi.fn<() => void>() };
    const [region, online] = toColumns({ headers, resized: true, resize });
    expect(region).toMatchObject({ width: 'var(--ft-column-a)' });
    expect(region?.onHeaderCell?.({})).toMatchObject({ resizer: { ...resize, columnKey: 'a' } });
    expect(online).toMatchObject({ children: [{ width: 'var(--ft-column-b)' }, { width: 'var(--ft-column-c)' }] });
    expect(online).not.toHaveProperty('width');
    expect(online?.onHeaderCell?.({})).not.toHaveProperty('resizer');
  });

  it('gives no widths until a column is resized', () => {
    expect(toColumns({ headers })[0]).toMatchObject({ width: undefined });
    expect(columnWidthVars(headers, new Map())).toEqual({});
  });

  it('sets the variables to the widths and to their sum, with 150 for a column without one', () => {
    expect(columnWidthVars(headers, new Map([['a', 60], ['c', 90.5], ['gone', 500]]))).toEqual({
      '--ft-column-a': '60px',
      '--ft-column-b': '150px',
      '--ft-column-c': '90.5px',
      '--ft-table-width': '300.5px'
    });
  });

  it('shares the card between the columns, or makes a wide table as wide as its content, until one is resized', () => {
    expect(tableScroll(headers, false, false)).toEqual({ x: 450 });
    expect(tableScroll([], false, false)).toEqual({ x: 0 });
    expect(tableScroll(headers, true, false)).toEqual({ x: 'max-content' });
    expect(tableScroll(headers, true, true)).toEqual({ x: 'var(--ft-table-width)' });
  });
});

describe('toColumns cell menu', () => {
  const header: TableHeader = { key: '0', label: 'region', isGroupBy: false, isTextLeft: true, formatterKey: '', children: [] };
  const region = { name: 'region', function: { class_name: 'select' } };
  const rightClick = () => ({ clientX: 10, clientY: 20, preventDefault: vi.fn<() => void>(), stopPropagation: vi.fn<() => void>() });

  function cellOf(record: TableRow['record'], onCellMenu?: OnCellMenu, format?: (value: number) => string) {
    const [column] = toColumns({ headers: [{ ...header, isTextLeft: false }], format, cellColumnOf: () => region, onCellMenu });
    const onCell = column && 'onCell' in column ? column.onCell : undefined;
    return onCell?.({ key: '0', record }) as HTMLAttributes<HTMLElement>;
  }

  it.each([
    ['Asia', 'Asia'],
    [1234.5, '1234.5'],
    [0, '0'],
    [false, 'false'],
    ['', '']
  ])('opens on a cell of %j with its raw value and its column, and keeps the event from the card', (value, raw) => {
    const onCellMenu = vi.fn<OnCellMenu>();
    const event = rightClick();
    cellOf({ '0': value }, onCellMenu, number => `$${number}`).onContextMenu?.(event as unknown as MouseEvent<HTMLElement>);
    expect(onCellMenu).toHaveBeenCalledExactlyOnceWith({ value: raw, column: region }, { x: 10, y: 20 });
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
  });

  it.each([[{ '0': null }], [{}]])('leaves a cell without a value (%j) to the card', record => {
    expect(cellOf(record, vi.fn<OnCellMenu>()).onContextMenu).toBeUndefined();
  });

  it("reads the cell's column only once its menu opens", () => {
    const columnOf = vi.fn<CellColumnOf>(() => region);
    const [column] = toColumns({ headers: [header], cellColumnOf: columnOf, onCellMenu: vi.fn<OnCellMenu>() });
    const cell = (column && 'onCell' in column ? column.onCell?.({ key: '0-1', record: { '0': 'Asia' }, depth: 1 }) : undefined) as HTMLAttributes<HTMLElement>;
    expect(columnOf).not.toHaveBeenCalled();
    cell.onContextMenu?.(rightClick() as unknown as MouseEvent<HTMLElement>);
    expect(columnOf).toHaveBeenCalledExactlyOnceWith(header, 1);
  });

  it('takes no right click without a menu to open', () => {
    expect(cellOf({ '0': 'Asia' }).onContextMenu).toBeUndefined();
  });
});

describe('toRows', () => {
  it('keys rows by their position in the whole table', () => {
    const rows = toRows(response.records, 40);
    expect(rows.map(row => row.key)).toEqual(['40', '41', '42']);
    expect(rows[0]?.record).toBe(response.records[0]);
  });
});

describe('sorting', () => {
  const header = (label: string): TableHeader => ({ key: label, label, isGroupBy: false, isTextLeft: true, formatterKey: '', children: [] });

  it('marks the sorted column', () => {
    const columns = toColumns({ headers: [header('region'), header('country')], sort: { column: 'country', direction: 'DESC' } });
    expect(columns.map(column => (column as { sortOrder?: unknown }).sortOrder)).toEqual([null, 'descend']);
  });

  it('sorts only by the headers that can', () => {
    const columns = toColumns({
      headers: [header('region'), header('country')],
      sort: { column: 'country', direction: 'DESC' },
      sortable: item => item.label === 'region'
    });
    expect(columns.map(column => (column as { sorter?: unknown }).sorter)).toEqual([true, false]);
    expect(columns.map(column => (column as { sortOrder?: unknown }).sortOrder)).toEqual([null, null]);
  });

  it('reads antd sorter as a sort', () => {
    expect(toTableSort({ column: { title: 'region' }, order: 'ascend' })).toEqual({ column: 'region', direction: 'ASC' });
    expect(toTableSort([{ column: { title: 'region' }, order: 'descend' }])).toEqual({ column: 'region', direction: 'DESC' });
    expect(toTableSort({ column: { title: 'region' }, order: undefined })).toBeUndefined();
    expect(toTableSort({ order: 'ascend' })).toBeUndefined();
  });
});

describe('tableNumberFormat', () => {
  it("uses v1's defaults: no display unit, 2 decimals, comma thousands", () => {
    expect(tableNumberFormat({})(6021738.87)).toBe('6,021,738.87');
    expect(tableNumberFormat({})(15)).toBe('15.00');
  });

  it('follows the stored precision, separators and display unit', () => {
    expect(tableNumberFormat({ precision: 0, thousandSep: '.', decimalPoint: ',' })(1234.5)).toBe('1.235');
    const options = { plotOptions: { table: { dataLabels: { displayUnit: 'default' } } } } as VizOptions;
    expect(tableNumberFormat(options)(52150)).toBe('52.15k');
  });
});

describe('tableCellText', () => {
  const number = { isTextLeft: false, isGroupBy: false };
  const format = tableNumberFormat({});

  it('formats numbers and numeric strings in number columns', () => {
    expect(tableCellText(1574222.1, number, format)).toBe('1,574,222.10');
    expect(tableCellText('8', number, format)).toBe('8.00');
  });

  it('keeps text, group by columns and values that are not numbers', () => {
    expect(tableCellText(12, { isTextLeft: true, isGroupBy: false }, format)).toBe('12');
    expect(tableCellText(12, { isTextLeft: false, isGroupBy: true }, format)).toBe('12');
    expect(tableCellText('n/a', number, format)).toBe('n/a');
    expect(tableCellText('', number, format)).toBe('');
    expect(tableCellText(true, number, format)).toBe('true');
  });

  it('shows -- for empty cells', () => {
    expect(tableCellText(null, number, format)).toBe('--');
    expect(tableCellText(undefined, { isTextLeft: true, isGroupBy: false }, format)).toBe('--');
  });
});

describe('headerColumnOf', () => {
  const header = (key: string, label: string): TableHeader => ({ key, label, isGroupBy: false, isTextLeft: false, formatterKey: '', children: [] });
  const region = { name: 'region', function: { class_name: 'group' } };
  const revenue = { name: 'total_revenue', function: { class_name: 'sum' } };

  it("reads a flatten table's column by the header's position, named by its label", () => {
    const columnOf = headerColumnOf({ class_name: 'table_chart_setting', columns: [region, revenue] });
    expect(columnOf(header('1', 'total_revenue'))).toEqual({ name: 'total_revenue', column: revenue });
    expect(columnOf(header('5', 'x'))).toEqual({ name: 'x', column: {} });
  });

  describe("in a flatten table, by the server's order of the columns", () => {
    const column = (name: string, className: string) => ({ name, function: { class_name: className } });
    /** The names of the columns read under header keys 0, 1, ... */
    const readBy = (columns: unknown[], count: number) => {
      const columnOf = headerColumnOf({ class_name: 'table_chart_setting', columns });
      return Array.from({ length: count }, (_, index) => columnOf(header(String(index), '')).column['name']);
    };
    const country = column('country', 'group');
    const profit = column('total_profit', 'avg');

    // The orders a server answered with.
    it.each([
      ['group, sum', [region, revenue], ['region', 'total_revenue']],
      ['group, sum, group', [region, revenue, country], ['region', 'country', 'total_revenue']],
      ['sum, group', [revenue, region], ['region', 'total_revenue']],
      ['sum, group, avg, group', [revenue, region, profit, country], ['region', 'country', 'total_revenue', 'total_profit']],
      ['select, select, select', [column('b', 'select'), column('a', 'select'), column('c', 'select')], ['b', 'a', 'c']],
      ['sum, avg', [revenue, profit], ['total_revenue', 'total_profit']],
      ['group, select, sum: the select is left out', [region, column('units', 'select'), revenue], ['region', 'total_revenue', undefined]]
    ])('%s', (_name, columns, names) => {
      expect(readBy(columns, names.length)).toEqual(names);
    });
  });

  it("reads a collapse table's column by its name in the label", () => {
    const columnOf = headerColumnOf({ class_name: 'group_table_chart_setting', columns: [region, revenue] });
    expect(columnOf(header('4f5daa', 'total_revenue by region'))).toEqual({ name: 'total_revenue', column: revenue });
    expect(columnOf(header('ab12cd', 'profit by region'))).toEqual({ name: 'profit by region', column: {} });
  });

  it('copes with a setting without columns', () => {
    expect(headerColumnOf({})(header('0', 'region'))).toEqual({ name: 'region', column: {} });
  });
});

describe('cellColumnOf', () => {
  const header = (key: string, label: string, isGroupBy = false): TableHeader => ({ key, label, isGroupBy, isTextLeft: false, formatterKey: '', children: [] });
  const region = { name: 'region', function: { class_name: 'group' } };
  const country = { name: 'country', function: { class_name: 'group' } };
  const revenue = { name: 'total_revenue', function: { class_name: 'sum' } };

  it("is a flatten table's column at the header's position, for group by columns too", () => {
    const columnOf = cellColumnOf({ class_name: 'table_chart_setting', columns: [region, country, revenue] });
    expect(columnOf(header('1', 'country', true), 0)).toBe(country);
    expect(columnOf(header('2', 'total_revenue'), 0)).toBe(revenue);
  });

  it("is a flatten table's column where the server put it, after the group by columns", () => {
    const columnOf = cellColumnOf({ class_name: 'table_chart_setting', columns: [region, revenue, country] });
    expect(columnOf(header('1', 'country', true), 0)).toBe(country);
    expect(columnOf(header('2', 'total_revenue'), 0)).toBe(revenue);
  });

  it("is the group at the row's depth under the one group header of a collapse table", () => {
    const columnOf = cellColumnOf({ class_name: 'group_table_chart_setting', columns: [region, revenue, country] });
    expect(columnOf(header('a', 'region', true), 0)).toBe(region);
    expect(columnOf(header('a', 'region', true), 1)).toBe(country);
    expect(columnOf(header('b', 'total_revenue by region'), 1)).toBe(revenue);
  });

  it("is the row group at the row's depth in a pivot table", () => {
    const columnOf = cellColumnOf({ class_name: 'pivot_table_chart_setting', rows: [region, country], columns: [{ name: 'sales_channel' }], values: [revenue] });
    expect(columnOf(header('a', 'region', true), 1)).toBe(country);
    expect(columnOf(header('b', 'Offline'), 1)).toBe(revenue);
  });

  it('is empty for a cell no column is known for', () => {
    expect(cellColumnOf({ class_name: 'pivot_table_chart_setting', rows: [region] })(header('a', 'region', true), 1)).toEqual({});
    expect(cellColumnOf({})(header('0', 'region'), 0)).toEqual({});
  });
});

describe('hasPages', () => {
  it('is false when every row of a short table is shown', () => {
    expect(hasPages({ total: 2, records: [{}, {}] })).toBe(false);
  });

  it('is true for more rows than shown, or more than 20', () => {
    expect(hasPages({ total: 5, records: [{}, {}] })).toBe(true);
    expect(hasPages({ total: 21, records: Array.from({ length: 21 }, () => ({})) })).toBe(true);
  });
});

describe('lastPageStart', () => {
  it.each([
    [95, 20, 80],
    [100, 20, 80],
    [101, 20, 100],
    [5, 20, 0],
    [0, 20, 0],
    [10, 0, 0],
    [-3, 20, 0]
  ])('of %i rows by %i is %i', (total, size, start) => {
    expect(lastPageStart(total, size)).toBe(start);
  });
});

describe('isPageListed', () => {
  const listed = (current: number, lastPage: number) => Array.from({ length: lastPage }, (_, index) => index + 1).filter(page => isPageListed(page, current, lastPage));

  it.each([
    [1, 10, [1, 2, 3]],
    [2, 10, [1, 2, 3]],
    [5, 10, [4, 5, 6]],
    [9, 10, [8, 9, 10]],
    [10, 10, [8, 9, 10]],
    [1, 2, [1, 2]],
    [1, 1, [1]]
  ])('on page %i of %i lists %j', (current, lastPage, pages) => {
    expect(listed(current, lastPage)).toEqual(pages);
  });
});
