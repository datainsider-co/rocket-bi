import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import responses from '@/core/query/queryResponses.fixture.json';
import type { Paging } from '@/core/query/QueryRequest';
import type { TableSort } from '@/core/query/tableSort';
import { visualizationResponseFromJson, type JsonTableResponse } from '@/core/query/VisualizationResponse';
import { CollapseTable } from './CollapseTable';
import { cellColumnOf, tableNumberFormat, type OnCellMenu } from './table.utils';
import { tableLookOf } from './tableStyle.utils';

const response = visualizationResponseFromJson(responses.group_table_chart_setting) as JsonTableResponse;
const columns = [{ name: 'region' }, { name: 'country' }, { name: 'total_revenue' }, { name: 'units_sold' }];

function renderTable(onSortChange = vi.fn<(sort: TableSort | undefined) => void>()) {
  render(
    <CollapseTable
      response={response}
      columns={columns}
      paging={{ from: 0, size: 20 }}
      onPageChange={vi.fn<(paging: Paging) => void>()}
      onSortChange={onSortChange}
      numberFormat={tableNumberFormat({})}
      look={tableLookOf({})}
    />
  );
  return onSortChange;
}

describe('CollapseTable', () => {
  it('shows the top groups, and a group expands into the next one and collapses again', async () => {
    renderTable();
    expect(screen.getByText('Asia')).toBeInTheDocument();
    expect(screen.queryByText('Bangladesh')).not.toBeInTheDocument();
    const [expandAsia] = screen.getAllByRole('button', { name: 'Expand' });
    if (!expandAsia) throw new Error('no toggle');
    await userEvent.click(expandAsia);
    expect(screen.getByText('Bangladesh')).toBeInTheDocument();
    expect(screen.getByText('1,948,296.96')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Collapse' }));
    expect(screen.queryByText('Bangladesh')).not.toBeInTheDocument();
  });

  it('pins no column, as v1', () => {
    renderTable();
    expect(document.querySelector('.ant-table-cell-fix')).toBeNull();
  });

  describe('right click', () => {
    const [region, country, revenue] = [
      { name: 'region', function: { class_name: 'group' } },
      { name: 'country', function: { class_name: 'group' } },
      { name: 'total_revenue', function: { class_name: 'sum' } }
    ];

    /** The table on a card that has a menu of its own. */
    function renderOnCard(shown: JsonTableResponse = response) {
      const onCellMenu = vi.fn<OnCellMenu>();
      const onCardMenu = vi.fn<() => void>();
      render(
        <div role="presentation" onContextMenu={onCardMenu}>
          <CollapseTable
            response={shown}
            columns={[region, country, revenue]}
            paging={{ from: 0, size: 20 }}
            onPageChange={vi.fn<(paging: Paging) => void>()}
            onSortChange={vi.fn<(sort: TableSort | undefined) => void>()}
            numberFormat={tableNumberFormat({})}
            look={tableLookOf({})}
            cellColumnOf={cellColumnOf({ class_name: 'group_table_chart_setting', columns: [region, country, revenue] })}
            onCellMenu={onCellMenu}
          />
        </div>
      );
      return { onCellMenu, onCardMenu };
    }

    it("opens a cell's menu with its raw value and column, and does not reach the card", async () => {
      const { onCellMenu, onCardMenu } = renderOnCard();
      fireEvent.contextMenu(screen.getByText('Asia'), { clientX: 5, clientY: 6 });
      expect(onCellMenu).toHaveBeenLastCalledWith({ value: 'Asia', column: region }, { x: 5, y: 6 });

      await userEvent.click(screen.getAllByRole('button', { name: 'Expand' })[0]!);
      fireEvent.contextMenu(screen.getByText('Bangladesh'));
      expect(onCellMenu).toHaveBeenLastCalledWith({ value: 'Bangladesh', column: country }, expect.anything());
      fireEvent.contextMenu(screen.getByText('1,948,296.96'));
      expect(onCellMenu).toHaveBeenLastCalledWith({ value: '1948296.96', column: revenue }, expect.anything());
      expect(onCardMenu).not.toHaveBeenCalled();
    });

    it('leaves headers and cells without a value to the card', () => {
      const { onCellMenu, onCardMenu } = renderOnCard({ ...response, records: [{ '960db2': 'Asia', '4f5daa': null }] });
      fireEvent.contextMenu(screen.getByRole('columnheader', { name: 'total_revenue by region' }));
      fireEvent.contextMenu(screen.getAllByText('--')[0]!);
      expect(onCardMenu).toHaveBeenCalledTimes(2);
      expect(onCellMenu).not.toHaveBeenCalled();
    });
  });

  it("sorts by the column a header shows, not by the header's label", async () => {
    const onSortChange = renderTable();
    // With a scroll width antd also draws a hidden row that measures the columns, titles included.
    await userEvent.click(screen.getByRole('columnheader', { name: 'total_revenue by region' }));
    expect(onSortChange).toHaveBeenCalledWith({ column: 'total_revenue', direction: 'ASC' });
  });
});
