import { readFileSync } from 'node:fs';
import { useState, type ReactNode } from 'react';
import { StyleProvider } from '@ant-design/cssinjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Table } from 'antd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import responses from '@/core/query/queryResponses.fixture.json';
import type { JsonObject } from '@/core/json/json';
import type { Paging } from '@/core/query/QueryRequest';
import type { TableSort } from '@/core/query/tableSort';
import { visualizationResponseFromJson, type JsonTableResponse, type VisualizationResponse } from '@/core/query/VisualizationResponse';
import type { VizOptions } from '@/core/query/vizOptions';
import type { SubRowQuery } from '../../chart-data/useSubRowQuery';
import type { DecorateColumn } from './columnDecorations';
import { PivotTable } from './PivotTable';
import { TableTooltipContext } from './TableTooltipContext';
import { TableTotalRow } from './TableTotalRow';
import { cellColumnOf, tableNumberFormat, type OnCellMenu } from './table.utils';
import { tableLookOf } from './tableStyle.utils';

/** A real response: region down, sales channel across, total_revenue and units_sold in each cell (3 regions kept). */
const response = visualizationResponseFromJson(responses.pivot_table_chart_setting) as JsonTableResponse;

const column = (name: string, className = 'group') => ({ name, function: { class_name: className } });
const setting = {
  class_name: 'pivot_table_chart_setting',
  rows: [column('region'), column('country')],
  columns: [column('sales_channel')],
  values: [column('total_revenue', 'sum'), column('units_sold', 'sum')]
};

/** The rows under Asia, as the server answers the sub row query. */
const asiaRows: VisualizationResponse = { ...response, records: [{ '960db2': 'Japan', e1015b: '1000' }] };

/** As in the app: antd's styles in a layer, which the table's own win over (jsdom leaves layers out). */
function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
      <StyleProvider layer>{children}</StyleProvider>
    </QueryClientProvider>
  );
}

function renderTable(subRows?: SubRowQuery, decorate?: DecorateColumn, onCellMenu?: OnCellMenu) {
  const onSortChange = vi.fn<(sort: TableSort | undefined) => void>();
  render(
    <Providers>
      <PivotTable
        response={response}
        setting={setting}
        options={{} as VizOptions}
        subRows={subRows}
        paging={{ from: 0, size: 20 }}
        onPageChange={vi.fn<(paging: Paging) => void>()}
        onSortChange={onSortChange}
        numberFormat={tableNumberFormat({})}
        look={tableLookOf({})}
        decorate={decorate}
        cellColumnOf={cellColumnOf(setting)}
        onCellMenu={onCellMenu}
      />
    </Providers>
  );
  return onSortChange;
}

describe('PivotTable', () => {
  it('shows the columns across over their values, and the totals', () => {
    renderTable();
    expect(screen.getByText('Offline')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader', { name: 'total_revenue' })).toHaveLength(2);
    expect(screen.getByText('17,238,363.32')).toBeInTheDocument();
    const total = screen.getByText('Total').closest('tr');
    if (!total) throw new Error('no total row');
    expect(within(total).getByText('127,922,581.89')).toBeInTheDocument();
  });

  it("shows each total, and their label, in its column's total style", () => {
    const colors: Record<string, string> = { region: 'rgb(1, 1, 1)', units_sold: 'rgb(2, 2, 2)' };
    renderTable(undefined, ({ label }) => ({ format: tableNumberFormat({}), totalStyle: colors[label] ? { color: colors[label] } : undefined }));
    expect(screen.getByText('Total')).toHaveStyle({ color: 'rgb(1, 1, 1)' });
    expect(screen.getByText('587,060.00')).toHaveStyle({ color: 'rgb(2, 2, 2)' });
    expect(screen.getByText('127,922,581.89')).not.toHaveStyle({ color: 'rgb(2, 2, 2)' });
  });

  it('shows the icon of a total beside it, or instead of it', () => {
    const layouts: Record<string, string> = { total_revenue: 'left', units_sold: 'only_icon' };
    renderTable(undefined, ({ label }) => ({ format: tableNumberFormat({}), totalIcon: layouts[label] ? { icon: '✅', layout: layouts[label], align: 'center' } : undefined }));
    expect(screen.getByText('127,922,581.89').closest('td')).toHaveTextContent('✅127,922,581.89');
    expect(screen.queryByText('587,060.00')).not.toBeInTheDocument();
    expect(screen.getByText('Total').closest('td')).toHaveTextContent(/^Total$/);
  });

  describe('a total wider than its column', () => {
    afterEach(() => void vi.useRealTimers());
    const icon = { icon: '✅', layout: 'left', align: 'center' };

    it.each([
      ['a plain cell', undefined],
      ['a colored cell', { totalStyle: { backgroundColor: 'rgb(255, 0, 0)' } }],
      ['a cell with an icon', { totalIcon: icon }],
      ['an icon alone', { totalIcon: { ...icon, layout: 'only_icon' } }]
    ])('is read in full in the tooltip of %s', (_name, look) => {
      vi.useFakeTimers();
      renderTable(undefined, () => ({ format: tableNumberFormat({}), ...look }));
      const cell = document.querySelectorAll('tfoot td')[1];
      fireEvent.mouseEnter(cell?.firstElementChild as Element);
      act(() => vi.advanceTimersByTime(1500));
      expect(screen.getByRole('tooltip')).toHaveTextContent('127,922,581.89');
    });

    it('has no tooltip without a text', () => {
      vi.useFakeTimers();
      const { container } = render(
        <Providers>
          <TableTooltipContext value={tableLookOf({}).tooltip}>
            <Table columns={[{ title: 'a' }]} summary={() => <TableTotalRow totals={{ cells: [{ key: 'a', text: '', isLabel: false }] }} />} />
          </TableTooltipContext>
        </Providers>
      );
      fireEvent.mouseEnter(container.querySelector('tfoot td > *') as Element);
      act(() => vi.advanceTimersByTime(1500));
      expect(screen.queryByRole('tooltip')).toBeNull();
    });
  });

  it('loads the rows under an expanded row', async () => {
    const subRows = vi.fn<SubRowQuery>(path => ({ queryKey: ['rows', ...path], queryFn: async () => asiaRows }));
    renderTable(subRows);
    const [expandAsia] = screen.getAllByRole('button', { name: 'Expand' });
    if (!expandAsia) throw new Error('no toggle');
    await userEvent.click(expandAsia);
    expect(await screen.findByText('Japan')).toBeInTheDocument();
    expect(subRows).toHaveBeenCalledWith(['Asia']);
  });

  it("opens a cell's menu on the row group at its depth or on its value, not on the total row", async () => {
    const onCellMenu = vi.fn<OnCellMenu>();
    renderTable(path => ({ queryKey: ['rows', ...path], queryFn: async () => asiaRows }), undefined, onCellMenu);
    fireEvent.contextMenu(screen.getByText('Asia'));
    expect(onCellMenu).toHaveBeenLastCalledWith({ value: 'Asia', column: setting.rows[0] }, expect.anything());
    await userEvent.click(screen.getAllByRole('button', { name: 'Expand' })[0]!);
    fireEvent.contextMenu(await screen.findByText('Japan'));
    expect(onCellMenu).toHaveBeenLastCalledWith({ value: 'Japan', column: setting.rows[1] }, expect.anything());
    fireEvent.contextMenu(screen.getByText('1,000.00'));
    expect(onCellMenu).toHaveBeenLastCalledWith({ value: '1000', column: setting.values[0] }, expect.anything());

    onCellMenu.mockClear();
    fireEvent.contextMenu(screen.getByText('Total'));
    fireEvent.contextMenu(screen.getByText('127,922,581.89'));
    fireEvent.contextMenu(screen.getByText('Offline'));
    expect(onCellMenu).not.toHaveBeenCalled();
  });

  it('sorts by the row group only', async () => {
    const onSortChange = renderTable();
    await userEvent.click(screen.getByRole('columnheader', { name: /region/ }));
    expect(onSortChange).toHaveBeenCalledWith({ column: 'region', direction: 'ASC' });
    onSortChange.mockClear();
    await userEvent.click(screen.getAllByRole('columnheader', { name: 'total_revenue' })[0]!);
    expect(onSortChange).not.toHaveBeenCalled();
  });

  describe('pinned first column', () => {
    const PINNED = 'ant-table-cell-fix-start';
    const cellOf = (text: string) => screen.getByText(text).closest('td, th') as HTMLElement;
    const regionHeader = () => screen.getByRole('columnheader', { name: /region/ });
    const pinnedCells = () => [...document.querySelectorAll<HTMLElement>(`.${PINNED}`)];

    function renderPivot({ shown = setting, answer = response, decorate }: { shown?: JsonObject; answer?: JsonTableResponse; decorate?: DecorateColumn } = {}) {
      return render(
        <Providers>
          <PivotTable
            response={answer}
            setting={shown}
            options={{} as VizOptions}
            subRows={path => ({ queryKey: ['rows', ...path], queryFn: async () => asiaRows })}
            paging={{ from: 0, size: 20 }}
            onPageChange={vi.fn<(paging: Paging) => void>()}
            onSortChange={vi.fn<(sort: TableSort | undefined) => void>()}
            numberFormat={tableNumberFormat({})}
            look={tableLookOf({})}
            decorate={decorate}
          />
        </Providers>
      );
    }

    const css = document.createElement('style');
    afterEach(() => css.remove());
    function withTableCss() {
      css.textContent = readFileSync(`${import.meta.dirname}/FlattenTable.css`, 'utf8');
      document.head.append(css);
    }

    it('pins the row group in the header, the rows and the total row, and no other column', () => {
      renderPivot();
      expect(pinnedCells()).toEqual([regionHeader(), ...response.records.map(record => cellOf(String(record['960db2']))), cellOf('Total')]);
    });

    it('pins nothing without row groups', () => {
      renderPivot({ shown: { ...setting, rows: [] } });
      expect(pinnedCells()).toEqual([]);
    });

    it("does not pin a table's only column, which keeps its color and its text beside the toggle", () => {
      renderPivot({
        shown: { ...setting, columns: [], values: [] },
        answer: { ...response, headers: response.headers.slice(0, 1) },
        decorate: () => ({ format: tableNumberFormat({}), cellStyle: () => ({ backgroundColor: 'rgb(255, 0, 0)' }) })
      });
      expect(pinnedCells()).toEqual([]);
      expect(cellOf('Asia').style.backgroundColor).toBe('rgb(255, 0, 0)');
      expect(within(cellOf('Asia')).getByRole('button', { name: 'Expand' })).toBeInTheDocument();
      expect(document.querySelector('.ant-table-cell-content')).toBeNull();
    });

    it('stays in place under the header and the total row, over the other cells', () => {
      withTableCss();
      renderPivot();
      const level = (element: Element | null) => Number(getComputedStyle(element as Element).zIndex);
      for (const cell of pinnedCells()) expect(getComputedStyle(cell)).toMatchObject({ position: 'sticky', textAlign: 'left', overflow: 'hidden' });
      expect(getComputedStyle(cellOf('17,238,363.32')).position).toBe('relative');
      // antd's box around the text; as a block it would go under the toggle.
      expect(getComputedStyle(cellOf('Asia').querySelector('.ant-table-cell-content') as Element).display).toBe('contents');
      expect(level(cellOf('Asia'))).toBeGreaterThan(0);
      expect(level(document.querySelector('thead'))).toBeGreaterThan(level(cellOf('Asia')));
      expect(level(document.querySelector('tfoot'))).toBeGreaterThan(level(cellOf('Asia')));
      // antd puts the header titles at 1, in the same context as the pinned header.
      expect(level(regionHeader())).toBeGreaterThan(1);
    });

    /** What the table's CSS sets on an element itself; jsdom computes neither container units nor every inherited value. */
    const declaredOf = (element: Element, property: string) =>
      [...(css.sheet?.cssRules ?? [])]
        .filter(rule => rule instanceof CSSStyleRule)
        .filter(rule => element.matches(rule.selectorText))
        .map(rule => rule.style.getPropertyValue(property))
        .filter(value => value !== '');

    it('takes half the card at most, whatever its texts, until a column is dragged', () => {
      withTableCss();
      renderPivot();
      const measured = () => [...document.querySelectorAll('.ant-table-measure-row > td')];
      const [first, ...others] = measured();
      for (const cell of [...pinnedCells(), first as Element]) expect(declaredOf(cell, 'max-width')).toEqual(['min(50cqi, 300px)']);
      for (const cell of [...others, cellOf('17,238,363.32')]) expect(declaredOf(cell, 'max-width')).toEqual([]);

      const handle = regionHeader().querySelector('.flatten-table__resizer') as Element;
      fireEvent.pointerDown(handle, { isPrimary: true, pointerId: 1, button: 0, clientX: 300 });
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 600 });
      fireEvent.pointerUp(handle, { pointerId: 1 });
      expect(pinnedCells()).not.toEqual([]);
      for (const cell of [...pinnedCells(), ...measured()]) expect(declaredOf(cell, 'max-width')).toEqual([]);
    });

    it('measures the first column of a table without a pinned one as it is', () => {
      withTableCss();
      renderPivot({ shown: { ...setting, rows: [] } });
      for (const cell of document.querySelectorAll('.ant-table-measure-row > td')) expect(declaredOf(cell, 'max-width')).toEqual([]);
    });

    it("cuts a total off with an ellipsis, plain, in its column's color or beside its icon", () => {
      withTableCss();
      renderPivot({ decorate: ({ label }) => ({ format: tableNumberFormat({}), ...(label === 'units_sold' && { totalStyle: { color: 'red' }, totalIcon: { icon: '✅', layout: 'left', align: 'center' } }) }) });
      for (const cell of document.querySelectorAll('tfoot td')) {
        const text = cell.querySelector('.flatten-table__total-text') as Element;
        expect(getComputedStyle(text)).toMatchObject({ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: '0px' });
        // The table's word wrap is on the cell, so nothing inside may set its own.
        expect(declaredOf(text, 'white-space')).toEqual([]);
        expect(declaredOf(cell, 'white-space')).toEqual(['var(--ft-total-white-space, nowrap)']);
      }
    });

    it("draws none of antd's scroll shadows, which would scroll along with the columns", () => {
      withTableCss();
      renderPivot();
      const container = document.querySelector('.ant-table-container') as Element;
      // jsdom computes no style for a pseudo element, so its rules are looked up.
      const rules = [...(css.sheet?.cssRules ?? [])].filter(rule => rule instanceof CSSStyleRule);
      const contentOf = (pseudo: string) =>
        rules.filter(rule => rule.selectorText.split(',').some(part => part.trim().endsWith(pseudo) && container.matches(part.replace(pseudo, '')))).map(rule => rule.style.content);
      expect(contentOf('::before')).toEqual(['none']);
      expect(contentOf('::after')).toEqual(['none']);
    });

    it("lays a cell's own color over the opaque backdrop, and leaves the other columns' as they are", () => {
      const cellStyle = () => ({ backgroundColor: 'rgba(255, 0, 0, 0.2)', color: 'rgb(1, 1, 1)' });
      renderPivot({ decorate: () => ({ format: tableNumberFormat({}), cellStyle }) });
      expect(cellOf('Asia').style.getPropertyValue('--ft-cell-bg')).toBe('rgba(255, 0, 0, 0.2)');
      expect(cellOf('Asia').style.backgroundColor).toBe('');
      expect(cellOf('Asia')).toHaveStyle({ color: 'rgb(1, 1, 1)' });
      expect(cellOf('17,238,363.32').style.backgroundColor).toBe('rgba(255, 0, 0, 0.2)');
    });
  });
});
