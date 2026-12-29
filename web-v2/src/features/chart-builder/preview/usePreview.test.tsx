import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DiProvider } from '@/app/di/DiContext';
import { dashboardFromJson } from '@/core/dashboard/Dashboard';
import fixture from '@/core/dashboard/dashboard.fixture.json';
import { WidgetClassName } from '@/core/dashboard/Widget';
import { createContainer } from '@/core/di/Container';
import type { JsonObject } from '@/core/json/json';
import { QueryService } from '@/core/query/QueryService';
import { visualizationResponseFromJson } from '@/core/query/VisualizationResponse';
import responses from '@/features/dashboard/charts/table/formatterResponses.fixture.json';
import { DashboardControlsProvider } from '@/features/dashboard/controls/DashboardControlsContext';
import { fakeQueryService } from '@/features/dashboard/testing';
import { ViewAsProvider } from '@/features/dashboard/view-as/ViewAsContext';
import { PreviewView } from './PreviewView';
import { usePreview } from './usePreview';

const dashboard = dashboardFromJson(fixture);
const column = (name: string, className: string) => ({
  name,
  function: { class_name: className, field: { class_name: 'table_field', db_name: 'sample_v2', tbl_name: 'sales', field_name: name, field_type: 'double' } }
});
const region = column('region', 'group');
const revenue = column('total_revenue', 'sum');
const storedSorts = [{ class_name: 'order_by', function: region.function, order: 'ASC' }];
const titled = (title: string) => ({ class_name: 'table_chart_setting', options: { title: { text: title } } });
const table = { class_name: 'group_table_chart_setting', columns: [region, revenue], sorts: storedSorts, formatters: [], options: titled('Sales') };
const chartJson = (setting: JsonObject): JsonObject => ({ class_name: WidgetClassName.Chart, id: -1, name: '', description: '', setting });

function setup(response: unknown) {
  const service = fakeQueryService();
  const requests: JsonObject[] = [];
  service.query = async request => {
    requests.push(request);
    return visualizationResponseFromJson(response);
  };
  const container = createContainer([di => di.bindValue(QueryService, service)]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DiProvider container={container}>
      <QueryClientProvider client={queryClient}>
        <ViewAsProvider>
          <DashboardControlsProvider dashboard={dashboard} storage={{ load: () => undefined, save: () => {}, remove: () => {} }}>
            {children}
          </DashboardControlsProvider>
        </ViewAsProvider>
      </QueryClientProvider>
    </DiProvider>
  );
  return { requests, wrapper };
}

async function renderPreview() {
  const { requests, wrapper } = setup(responses.group_table.response);
  const { result, rerender } = renderHook(({ json }) => usePreview(json, 1), { wrapper, initialProps: { json: chartJson(table) } });
  await waitFor(() => expect(result.current.data.isSuccess).toBe(true));
  return { requests, result, rerender };
}

const byRevenue = { column: 'total_revenue', direction: 'DESC' } as const;
const secondPage = { from: 20, size: 20 };

describe('usePreview', () => {
  it('sorts the query by the clicked header, from the first page', async () => {
    const { requests, result } = await renderPreview();
    act(() => result.current.table.onPageChange(secondPage));
    await waitFor(() => expect(requests.at(-1)).toMatchObject({ from: 20 }));

    act(() => result.current.table.onSortChange(byRevenue));

    expect(result.current.table).toMatchObject({ sort: byRevenue, paging: { from: 0 } });
    await waitFor(() =>
      expect(requests.at(-1)).toMatchObject({ from: 0, query_setting: { sorts: [{ class_name: 'order_by', function: revenue.function, order: 'DESC' }] } })
    );
  });

  it('keeps the sort on another page', async () => {
    const { requests, result } = await renderPreview();
    act(() => result.current.table.onSortChange(byRevenue));
    act(() => result.current.table.onPageChange(secondPage));

    expect(result.current.table).toMatchObject({ sort: byRevenue, paging: secondPage });
    await waitFor(() => expect(requests.at(-1)).toMatchObject({ from: 20, query_setting: { sorts: [{ order: 'DESC' }] } }));
  });

  it("drops a slicer's picked range once its numbers become dates", async () => {
    const { wrapper } = setup(responses.group_table.response);
    const slicer = (isNumber: boolean) =>
      chartJson({ class_name: 'input_control_chart_setting', values: [], options: { class_name: 'slice_filter_setting', options: { dynamic_settings: { is_number: isNumber } } } });
    const { result, rerender } = renderHook(({ json }) => usePreview(json, 1), { wrapper, initialProps: { json: slicer(true) } });
    const range = { min_value: ['10'], max_value: ['20'] };
    act(() => result.current.filter.onChange(range));
    rerender({ json: slicer(true) });
    expect(result.current.filter.entry).toEqual(range);

    rerender({ json: slicer(false) });
    expect(result.current.filter.entry).toBeUndefined();
  });

  it('keeps the pick of another filter whose columns change', async () => {
    const { wrapper } = setup(responses.group_table.response);
    const created = { name: 'created', function: { class_name: 'group', field: { class_name: 'table_field', field_name: 'created', field_type: 'datetime' } } };
    const dateSelect = (values: JsonObject[]) =>
      chartJson({ class_name: 'input_control_chart_setting', values, options: { class_name: 'date_select_filter_setting', options: {} } });
    const { result, rerender } = renderHook(({ json }) => usePreview(json, 1), { wrapper, initialProps: { json: dateSelect([]) } });
    const range = { min_value: ['2026-01-01 00:00:00'], max_value: ['2026-01-31 23:59:59'] };
    act(() => result.current.filter.onChange(range));

    rerender({ json: dateSelect([created]) });
    expect(result.current.filter.entry).toEqual(range);
  });

  it("goes back to the chart's own sorts when the sort is taken off", async () => {
    const { result } = await renderPreview();
    act(() => result.current.table.onSortChange(byRevenue));
    act(() => result.current.table.onSortChange(undefined));

    expect(result.current.table.sort).toBeUndefined();
    expect(result.current.query.setting['sorts']).toEqual(storedSorts);
  });

  it('drops the sort and the page when the zones change', async () => {
    const { requests, result, rerender } = await renderPreview();
    act(() => result.current.table.onSortChange(byRevenue));
    act(() => result.current.table.onPageChange(secondPage));

    rerender({ json: chartJson({ ...table, columns: [region, revenue, column('units_sold', 'sum')] }) });

    expect(result.current.table.sort).toBeUndefined();
    expect(result.current.table.paging.from).toBe(0);
    await waitFor(() => expect(requests.at(-1)).toMatchObject({ from: 0, query_setting: { columns: { length: 3 }, sorts: storedSorts } }));
  });

  it('keeps the sort and the page when only the options and their formatters change', async () => {
    const { result, rerender } = await renderPreview();
    act(() => result.current.table.onSortChange(byRevenue));
    act(() => result.current.table.onPageChange(secondPage));

    rerender({ json: chartJson({ ...structuredClone(table), options: titled('Revenue'), formatters: [column('total_profit', 'sum')] }) });

    expect(result.current.table).toMatchObject({ sort: byRevenue, paging: secondPage });
    expect(result.current.query.setting).toMatchObject({ options: titled('Revenue'), formatters: [{ name: 'total_profit' }], sorts: [{ order: 'DESC' }] });
  });

  it('gives the renderer the setting it queried', async () => {
    const { result } = await renderPreview();
    act(() => result.current.table.onSortChange(byRevenue));
    expect(result.current.table.setting).toBe(result.current.query.setting);
  });

  it('does not change the chart that is saved', async () => {
    const before = structuredClone(table);
    const { result } = await renderPreview();
    act(() => result.current.table.onSortChange(byRevenue));

    expect(result.current.chart?.setting).toEqual(before);
    expect(result.current.chart?.json).toEqual(chartJson(before));
  });
});

describe('the preview of a table', () => {
  function Preview({ setting }: { setting: JsonObject }) {
    return <PreviewView preview={usePreview(chartJson(setting), 1)} dashboardId={1} themeColors={[]} />;
  }

  it.each([
    ['collapse', responses.group_table],
    ['pivot', responses.pivot]
  ])('sorts a %s table by a click on its header', async (_name, recorded) => {
    const { requests, wrapper } = setup(recorded.response);
    render(<Preview setting={recorded.request} />, { wrapper });

    await userEvent.click(await screen.findByRole('columnheader', { name: 'region' }));

    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]).toMatchObject({ from: 0, query_setting: { sorts: [{ function: { field: { field_name: 'region' } }, order: 'ASC' }] } });
    expect(await screen.findByRole('columnheader', { name: 'region' })).toHaveAttribute('aria-sort', 'ascending');
  });
});
