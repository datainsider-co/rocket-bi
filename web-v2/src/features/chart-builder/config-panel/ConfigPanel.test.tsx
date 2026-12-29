import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp } from 'antd';
import { DiProvider } from '@/app/di/DiContext';
import type { ChartControl } from '@/core/chart-builder/chartControls';
import stored from '@/core/chart-builder/builder.fixture.json';
import { createContainer } from '@/core/di/Container';
import type { JsonObject } from '@/core/json/json';
import { QueryService } from '@/core/query/QueryService';
import { visualizationResponseFromJson } from '@/core/query/VisualizationResponse';
import { BuilderDndProvider } from '../dnd/BuilderDndProvider';
import { droppedControl } from '../dnd/builderDnd.utils';
import { BuilderProvider, useBuilder } from '../state/BuilderContext';
import { ConfigPanel } from './ConfigPanel';

const widget = (id: number): JsonObject => {
  const found = stored.widgets.find(item => item.id === id);
  if (!found) throw new Error(`no widget ${id}`);
  return found;
};

const defaultControls: ChartControl[] = [{ id: 31, title: 'Revenue by country', chartType: 'column', infoType: 'Normal', data: { id: 31 } }];

const functionControl = (id: number, title: string): ChartControl => ({
  id,
  title,
  chartType: 'tab_filter',
  infoType: 'FunctionController',
  data: { id, display_name: title, chart_info_type: 'FunctionController' }
});

/** Widget 31 with its x axis made from the control "Group by". */
function controlledWidget(): JsonObject {
  const copy = structuredClone(widget(31)) as { extra_data: { configs: { x_axis: JsonObject[] } } };
  const [item] = copy.extra_data.configs.x_axis;
  const control = droppedControl(functionControl(50, 'Group by'));
  copy.extra_data.configs.x_axis = [{ ...item, name: 'Group by', function_family: 'Dynamic', field: control.field, dynamic_function: control.dynamicFunction ?? {} }];
  return copy as unknown as JsonObject;
}

/** Shows the builder's data, to check what the panel changed. */
function Probe() {
  const { state } = useBuilder();
  return <output data-testid="data">{JSON.stringify(state.data)}</output>;
}

const dataOf = () => JSON.parse(screen.getByTestId('data').textContent ?? '{}') as { configs: Record<string, JsonObject[]>; filters: Record<string, JsonObject[]> };

function renderPanel(start: number | JsonObject, controls: readonly ChartControl[] = defaultControls) {
  const query = vi.fn<QueryService['query']>(async () =>
    visualizationResponseFromJson({
      class_name: 'json_table_response',
      headers: [{ key: '0', label: 'region', is_group_by: false, is_text_left: true, formatter_key: '' }],
      records: [{ '0': 'Asia' }, { '0': 'Europe' }, { '0': 'Africa' }],
      total: 3
    })
  );
  const container = createContainer([di => di.bindValue(QueryService, { query, queryAs: vi.fn<QueryService['queryAs']>(), export: vi.fn<QueryService['export']>() })]);
  render(
    <DiProvider container={container}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AntApp>
          <BuilderProvider start={{ widget: typeof start === 'number' ? widget(start) : start }} controls={controls} dashboardId={3}>
            <BuilderDndProvider>
              <ConfigPanel />
              <Probe />
            </BuilderDndProvider>
          </BuilderProvider>
        </AntApp>
      </QueryClientProvider>
    </DiProvider>
  );
  return { query };
}

describe('ConfigPanel', () => {
  it("shows the chart type's zones, Sorting and the filters", () => {
    renderPanel(31);
    const xAxis = screen.getByRole('region', { name: 'X-Axis' });
    expect(within(xAxis).getByText('country')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Function type of total_profit' })).toHaveTextContent('Average');
    const sorting = screen.getByRole('region', { name: 'Sorting' });
    expect(within(sorting).getByRole('button', { name: 'Sorting of total_revenue' })).toHaveTextContent('Descending');
    expect(within(sorting).getByText('Top 10 value(s)')).toBeInTheDocument();
    const filters = screen.getByRole('region', { name: 'Filters' });
    expect(within(filters).getByText('Asia')).toBeInTheDocument();
    expect(within(filters).getByText('Europe')).toBeInTheDocument();
  });

  it("changes an item's function from its menu", async () => {
    const user = userEvent.setup();
    renderPanel(31);
    await user.click(screen.getByRole('button', { name: 'Function type of total_profit' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Maximum' }));
    expect(dataOf().configs['y_axis']?.[1]).toMatchObject({ name: 'total_profit', functionType: 'Maximum' });
  });

  it('swaps a chart control by its name', async () => {
    const user = userEvent.setup();
    renderPanel(controlledWidget(), [functionControl(60, 'Split by'), functionControl(50, 'Group by'), ...defaultControls]);
    await user.click(screen.getByRole('button', { name: 'Change control of Group by' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Group by', 'Split by']);
    await user.click(within(menu).getByRole('menuitem', { name: 'Split by' }));
    expect(screen.getByRole('button', { name: 'Change control of Split by' })).toHaveTextContent('Split by');
    expect(dataOf().configs['x_axis']).toMatchObject([{ id: 336, name: 'Split by', dynamicFunction: { id: 60 } }]);
  });

  it('opens the control menu from the keyboard', async () => {
    const user = userEvent.setup();
    renderPanel(controlledWidget(), [functionControl(50, 'Group by')]);
    screen.getByRole('button', { name: 'Change control of Group by' }).focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('menuitem', { name: 'Group by' })).toBeInTheDocument();
  });

  it('does not open the control menu after dragging the item by its name', async () => {
    const user = userEvent.setup();
    renderPanel(controlledWidget(), [functionControl(50, 'Group by')]);
    const name = screen.getByRole('button', { name: 'Change control of Group by' });
    await user.pointer([
      { keys: '[MouseLeft>]', target: name, coords: { x: 0, y: 0 } },
      { target: name, coords: { x: 40, y: 0 } },
      { keys: '[/MouseLeft]', target: name }
    ]);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('renames an item and sets its top N in the Config dialog', async () => {
    const user = userEvent.setup();
    renderPanel(31);
    await user.click(screen.getByRole('button', { name: 'More actions for total_revenue' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Config' }));
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText('Display name');
    await user.clear(name);
    await user.type(name, 'Revenue sorted');
    const topN = within(dialog).getByLabelText('Top N');
    await user.clear(topN);
    await user.type(topN, '5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(dataOf().configs['sorting']?.[0]).toMatchObject({ name: 'Revenue sorted', numElemsShown: 5, sorting: 'Descending' }));
  });

  it('keeps the dialog open on an invalid top N', async () => {
    const user = userEvent.setup();
    renderPanel(31);
    await user.click(screen.getByRole('button', { name: 'More actions for total_revenue' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Config' }));
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Top N'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Field is required.')).toBeInTheDocument();
  });

  it('removes an item', async () => {
    const user = userEvent.setup();
    renderPanel(31);
    await user.click(screen.getByRole('button', { name: 'More actions for country' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }));
    expect(dataOf().configs['x_axis']).toEqual([]);
  });

  it("ticks the column's values from the server", async () => {
    const user = userEvent.setup();
    const { query } = renderPanel(31);
    await user.click(screen.getByRole('button', { name: 'Edit filter region' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Africa' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(Object.values(dataOf().filters)[0]?.[0]).toMatchObject({ allValues: ['Asia', 'Europe', 'Africa'] });
    expect(query.mock.calls[0]?.[0]).toMatchObject({ from: 0, size: 80, dashboard_id: 3, query_setting: { class_name: 'table_chart_setting' } });
  });

  it('takes a condition from a chart control', async () => {
    const user = userEvent.setup();
    renderPanel(31);
    await user.click(screen.getByRole('button', { name: 'Edit filter region' }));
    await user.click(await screen.findByRole('radio', { name: 'Chart Control' }));
    await user.click(screen.getByRole('combobox', { name: 'Chart control' }));
    await user.click(await screen.findByText('Revenue by country', { selector: '.ant-select-item-option-content *' }));
    await user.click(screen.getByRole('combobox', { name: 'Control values' }));
    await user.click(await screen.findByText('Selected value', { selector: '.ant-select-item-option-content' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(Object.values(dataOf().filters)[0]?.[0]).toMatchObject({ controlId: 31, allValues: ['selected_value'] });
    expect(screen.getByText('Revenue by country: Selected value')).toBeInTheDocument();
  });

  it('removes a condition with its group', async () => {
    const user = userEvent.setup();
    renderPanel(31);
    await user.click(screen.getByRole('button', { name: 'More actions for filter region' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }));
    expect(dataOf().filters).toEqual({});
  });
});
