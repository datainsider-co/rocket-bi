import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ChartWidget } from '@/core/dashboard/Widget';
import type { JsonObject } from '@/core/json/json';
import { visualizationResponseFromJson, type JsonTableResponse } from '@/core/query/VisualizationResponse';
import { vizFromSetting } from '@/core/query/vizOptions';
import type { SubRowQuery } from '../chart-data/useSubRowQuery';
import { ChartRenderer, type CrossFilter, type TablePaging } from './ChartRenderer';
import responses from './table/formatterResponses.fixture.json';

/** What v1 saved with the formatters of the fixture: a scale by total_profit, a font color by the first region. */
const VIZ = {
  class_name: 'table_chart_setting',
  options: {
    conditional_formatting: {
      total_revenue: {
        label: 'total_revenue',
        background_color: {
          enabled: true,
          format_type: 'scale',
          apply_to: 'values_only',
          summarization: 'sum',
          base_on_field: { class_name: 'table_field', db_name: 'sample_v2', tbl_name: 'sales', field_name: 'total_profit' },
          scale: { min: { type: 'default', color: '#000000' }, max: { type: 'default', color: '#ffffff' } }
        },
        color: {
          enabled: true,
          format_type: 'rules',
          apply_to: 'values_only',
          summarization: 'first',
          base_on_field: { class_name: 'table_field', db_name: 'sample_v2', tbl_name: 'sales', field_name: 'region' },
          rules: { color_rules: [{ first_condition: { condition_type: 'blank' }, value: '#ff0000' }] }
        }
      }
    }
  }
};

function renderTable(recorded: { request: JsonObject; response: unknown }, subRows?: SubRowQuery, onCellMenu?: CrossFilter['onCellMenu'], queried?: TablePaging['setting'], setting: JsonObject = { ...recorded.request, options: VIZ }) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ChartRenderer
        widget={{ setting } as unknown as ChartWidget}
        viz={vizFromSetting(setting)}
        response={visualizationResponseFromJson(recorded.response)}
        themeColors={[]}
        table={{ paging: { from: 0, size: 20 }, onPageChange: vi.fn<() => void>(), onSortChange: vi.fn<() => void>(), subRows, setting: queried }}
        crossFilter={{ selected: [], onSelect: vi.fn<() => void>(), onPointMenu: vi.fn<() => void>(), onCellMenu }}
      />
    </QueryClientProvider>
  );
}

const headerNames = () => screen.getAllByRole('columnheader').map(header => header.textContent);

describe("ChartRenderer on tables with v1's formatter columns", () => {
  it("does not show v1's formatter columns in a collapse table, and colors its cells by them", () => {
    renderTable(responses.group_table);
    expect(headerNames()).toEqual(['region', 'total_revenue', 'units_sold']);
    // The cell's own value would give rgb(31, 31, 31).
    expect(screen.getByText('16,688,434.69').closest('td')).toHaveStyle({ backgroundColor: 'rgb(35, 35, 35)', color: '#ff0000' });
    expect(screen.getByText('67,840.00').closest('td')?.style.backgroundColor).toBe('');
  });

  it("does not show v1's formatter columns in a pivot table, and colors its cells by the ones of their column value", () => {
    renderTable(responses.pivot);
    expect(headerNames()).toEqual(['region', 'Offline', 'Online']);
    expect(screen.getByText('17,238,363.32').closest('td')).toHaveStyle({ backgroundColor: 'rgb(77, 77, 77)', color: '#ff0000' });
    // The cell's own value would give rgb(76, 76, 76).
    expect(screen.getByText('17,091,879.93').closest('td')).toHaveStyle({ backgroundColor: 'rgb(80, 80, 80)' });
    expect(screen.getByText('127,922,581.89')).toBeInTheDocument();
  });

  it("colors a pivot table's totals by the formatter's total of their column value, and only them", () => {
    const { background_color: background } = VIZ.options.conditional_formatting.total_revenue;
    // total_profit's totals: 39,034,614 offline, 34,747,066 online.
    const rule = { first_condition: { condition_type: 'greater_than', value: '36000000' }, second_condition: { condition_type: 'less_than', value: '40000000' }, value: '#ff0000' };
    const formatting = { ...background, format_type: 'rules', apply_to: 'totals_only', rules: { color_rules: [rule] } };
    const options = { conditional_formatting: { total_revenue: { background_color: formatting } } };
    renderTable(responses.pivot, undefined, undefined, undefined, { ...responses.pivot.request, options: { ...VIZ, options } });
    // The box that fills the total's cell has its color.
    const boxOf = (text: string) => screen.getByText(text).closest('td')?.firstElementChild as HTMLElement;
    expect(boxOf('127,922,581.89')).toHaveStyle({ backgroundColor: '#ff0000' });
    expect(boxOf('122,848,776.48').style.backgroundColor).toBe('');
    expect(boxOf('Total').style.backgroundColor).toBe('');
    expect(screen.getByText('17,238,363.32').closest('td')?.style.backgroundColor).toBe('');
  });

  it('colors the rows loaded under a pivot row', async () => {
    const [region] = responses.pivot.request.rows;
    const loaded = visualizationResponseFromJson(responses.pivot.response) as JsonTableResponse;
    const records = [{ '960db2': 'Japan', e1015b: '1000', '7fa1f9': '14701641.599999998' }];
    const subRows: SubRowQuery = path => ({ queryKey: ['rows', ...path], queryFn: async () => ({ ...loaded, records }) });
    renderTable({ ...responses.pivot, request: { ...responses.pivot.request, rows: [region, { ...region, name: 'country' }] } }, subRows);
    await userEvent.click(screen.getAllByRole('button', { name: 'Expand' })[0]!);
    expect((await screen.findByText('1,000.00')).closest('td')).toHaveStyle({ backgroundColor: 'rgb(255, 255, 255)' });
  });
});

describe("ChartRenderer's table cell menu", () => {
  const [region, revenue] = responses.group_table.request.columns;

  it("opens with the cell's raw value and its column", () => {
    const onCellMenu = vi.fn<NonNullable<CrossFilter['onCellMenu']>>();
    renderTable(responses.group_table, undefined, onCellMenu);
    fireEvent.contextMenu(screen.getByText('16,688,434.69'));
    expect(onCellMenu).toHaveBeenLastCalledWith({ value: '1.668843469E7', column: revenue }, expect.anything());
  });

  it('takes the column from the setting that was queried, where a tab control picked another one', () => {
    const picked = { ...region!, name: 'region', function: { class_name: 'group', field: { ...region!.function.field, field_name: 'area' } } };
    const onCellMenu = vi.fn<NonNullable<CrossFilter['onCellMenu']>>();
    renderTable(responses.group_table, undefined, onCellMenu, { ...responses.group_table.request, columns: [picked, revenue] });
    fireEvent.contextMenu(screen.getByText('Australia and Oceania'));
    expect(onCellMenu).toHaveBeenLastCalledWith({ value: 'Australia and Oceania', column: picked }, expect.anything());
  });
});

describe('ChartRenderer on a flatten table with its aggregate before the group by column', () => {
  it("colors the aggregate's cells, which the server put last, by its formatting", () => {
    const [region, revenue] = responses.group_table.request.columns;
    const request = { class_name: 'table_chart_setting', columns: [revenue, region], formatters: [] };
    const scale = VIZ.options.conditional_formatting.total_revenue.background_color;
    const setting = {
      ...request,
      options: { ...VIZ, options: { conditional_formatting: { total_revenue: { background_color: { ...scale, base_on_field: revenue!.function.field } } } } }
    };
    const header = (key: string, label: string, isGroupBy: boolean) => ({ key, label, is_group_by: isGroupBy, is_text_left: isGroupBy, formatter_key: '' });
    const response = {
      class_name: 'json_table_response',
      headers: [header('0', 'region', true), header('1', 'total_revenue', false)],
      records: [{ '0': 'Asia', '1': '100' }],
      total: 1,
      min_max_values: [{ value_name: 'total_revenue', min: 0, max: 100 }]
    };
    renderTable({ request, response }, undefined, undefined, undefined, setting);
    expect(screen.getByText('100.00').closest('td')).toHaveStyle({ backgroundColor: 'rgb(255, 255, 255)' });
    expect(screen.getByText('Asia').closest('td')?.style.backgroundColor).toBe('');
  });

  it('colors by the columns that were queried, where a tab control turned an aggregate into a group by', () => {
    const [region, revenue, units] = responses.group_table.request.columns;
    const request = { class_name: 'table_chart_setting', columns: [revenue, units], formatters: [] };
    const scale = VIZ.options.conditional_formatting.total_revenue.background_color;
    const setting = {
      ...request,
      options: { ...VIZ, options: { conditional_formatting: { total_revenue: { background_color: { ...scale, base_on_field: revenue!.function.field } } } } }
    };
    const header = (key: string, label: string, isGroupBy: boolean) => ({ key, label, is_group_by: isGroupBy, is_text_left: isGroupBy, formatter_key: '' });
    const response = {
      class_name: 'json_table_response',
      headers: [header('0', 'region', true), header('1', 'total_revenue', false)],
      records: [{ '0': 'Asia', '1': '100' }],
      total: 1,
      min_max_values: [{ value_name: 'total_revenue', min: 0, max: 100 }]
    };
    renderTable({ request, response }, undefined, undefined, { ...request, columns: [revenue, region] }, setting);
    expect(screen.getByText('100.00').closest('td')).toHaveStyle({ backgroundColor: 'rgb(255, 255, 255)' });
  });

  it('hides the formatters queried as its last columns, and colors by them', () => {
    const [region, revenue] = responses.group_table.request.columns;
    const [formatter] = responses.group_table.request.formatters;
    const request = { class_name: 'table_chart_setting', columns: [region, revenue], formatters: [{ ...formatter, name: '__formatter_0__' }] };
    const response = {
      class_name: 'json_table_response',
      headers: [
        { key: '0', label: 'region', is_group_by: true, is_text_left: true, formatter_key: '' },
        { key: '1', label: 'total_revenue', is_group_by: false, is_text_left: false, formatter_key: '' },
        { key: '2', label: '__formatter_0__', is_group_by: false, is_text_left: false, formatter_key: 'totalRevenue_background' }
      ],
      records: [{ '0': 'Asia', '1': '100', '2': '5' }],
      total: 1,
      min_max_values: [{ value_name: '__formatter_0__', min: 0, max: 5 }]
    };
    renderTable({ request, response });
    expect(headerNames()).toEqual(['region', 'total_revenue']);
    expect(screen.getByText('100.00').closest('td')).toHaveStyle({ backgroundColor: 'rgb(255, 255, 255)' });
  });
});
