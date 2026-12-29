import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChartType } from '@/core/chart-builder/chartType';
import type { SeriesOneResponse } from '@/core/query/VisualizationResponse';
import stored from '@/core/chart-builder/builder.fixture.json';
import sent from '@/core/chart-builder/builderRequests.fixture.json';
import type { ControlEntry } from '@/features/dashboard/controls/controls.utils';
import { FieldChoicesContext } from '../config-panel/FieldChoicesContext';
import type { FieldNode } from '../field-tree/fieldTree.utils';
import { BuilderProvider, useBuilder } from '../state/BuilderContext';
import type { BuilderStart } from '../state/useBuilderState';
import { SettingsPanel } from './SettingsPanel';

const response: SeriesOneResponse = {
  kind: 'series_one',
  xAxis: ['Asia'],
  yAxis: [],
  series: [
    { name: 'Revenue', data: [1] },
    { name: 'total_profit', data: [2] }
  ]
};

/** Shows the builder's stored viz options, to check what the tabs changed. */
function Probe() {
  const { state } = useBuilder();
  return <output data-testid="options">{JSON.stringify(state.options['options'])}</output>;
}

const options = () => JSON.parse(screen.getByTestId('options').textContent ?? '{}') as Record<string, Record<string, unknown>>;

function renderPanel(start: BuilderStart | string, filterEntry?: ControlEntry) {
  render(
    <BuilderProvider start={typeof start === 'string' ? { chartType: start } : start} controls={[]}>
      <SettingsPanel response={response} themeColors={['#111111', '#222222']} filterEntry={filterEntry} />
      <Probe />
    </BuilderProvider>
  );
}

describe('SettingsPanel', () => {
  it('saves the title on Enter, stored snake_case', async () => {
    renderPanel(ChartType.Column);
    const title = screen.getByRole('textbox', { name: 'Title text' });
    await userEvent.clear(title);
    await userEvent.type(title, 'Revenue by region{Enter}');
    expect(options()['title']).toMatchObject({ text: 'Revenue by region' });
  });

  it('turns the dual axis on with the second series on it', async () => {
    renderPanel(ChartType.Line);
    await userEvent.click(screen.getByText('Dual Y Axis'));
    const [on] = screen.getAllByRole('switch', { name: 'On' });
    if (!on) throw new Error('no On switch');
    await userEvent.click(on);
    expect(options()['y_axis']).toMatchObject([{}, { visible: true }]);
    expect(options()['plot_options']).toMatchObject({ series: { response: { total_profit: { y_axis: 1 } } } });
  });

  it('draws one series of a column chart as a line, with a dash style and a width', async () => {
    renderPanel(ChartType.Column);
    await userEvent.click(screen.getByText('Display'));
    expect(screen.queryByText('Dash style')).not.toBeInTheDocument();
    expect(screen.queryByText('Line width')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('combobox', { name: /^Type/ }));
    await userEvent.click(screen.getByTitle('Line'));
    expect(options()['plot_options']).toMatchObject({ series: { response: { revenue: { type: 'line' } } } });
    expect(screen.getByText('Dash style')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('combobox', { name: /^Line width/ }));
    await userEvent.click(screen.getByTitle('10'));
    expect(options()['plot_options']).toMatchObject({ series: { response: { revenue: { type: 'line', line_width: 10 } } } });
  });

  it('shows the stack tab on areas only', () => {
    renderPanel(ChartType.Area);
    expect(screen.getByText('Stack')).toBeInTheDocument();
  });

  it('gives pies a label style', async () => {
    renderPanel(ChartType.Pie);
    await userEvent.click(screen.getByText('Data Label'));
    expect(screen.getByText('Label style')).toBeInTheDocument();
  });

  it.each([ChartType.ColumnDrilldown, ChartType.BarDrilldown, ChartType.PieDrilldown])("gives %s v1's drilldown tabs, its labels a switch and a font only", async chartType => {
    renderPanel(chartType);
    const tabs = ['Title & Subtitle', 'Data Color', 'Data Label', 'Background', 'Tooltip', 'Other'];
    for (const tab of tabs) expect(screen.getByText(tab)).toBeInTheDocument();
    for (const absent of ['Legend', 'X Axis', 'Y Axis', 'General']) expect(screen.queryByText(absent)).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Data Label'));
    expect(screen.queryByText('Label style')).not.toBeInTheDocument();
    expect(screen.queryByText('Label position')).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Other'));
    expect(screen.getByText('Enable external filter')).toBeInTheDocument();
    expect(screen.queryByText('Enable drilldown')).not.toBeInTheDocument();
    expect(screen.queryByText('Enable cross filter')).not.toBeInTheDocument();
  });

  it("stores a drilldown chart's label switch under the series and its first level, as v1 did", async () => {
    renderPanel(ChartType.PieDrilldown);
    await userEvent.click(screen.getByText('Data Label'));
    await userEvent.click(screen.getByRole('switch', { name: 'On' }));
    expect(options()['plot_options']).toMatchObject({ series: { data_labels: { enabled: true }, levels: [{ data_labels: { enabled: true } }] } });
    await userEvent.click(screen.getAllByRole('button', { name: /revert/i }).at(-1)!);
    expect(options()['plot_options']).toMatchObject({ series: { data_labels: { enabled: false }, levels: [{ data_labels: { enabled: false, style: { color: 'var(--text-color)' } } }] } });
  });

  it('lets tables turn their title off', async () => {
    renderPanel(ChartType.Table);
    await userEvent.click(screen.getByRole('switch', { name: 'Title' }));
    expect(options()['title']).toMatchObject({ enabled: false });
  });

  it("colors a collapse table's toggle once its rows expand, and formats its shown columns", async () => {
    renderPanel({ widget: sent.collapse_table });
    const collapseTab = screen.getByText('Collapsed And Expanded');
    await userEvent.click(collapseTab);
    const panel = collapseTab.closest<HTMLElement>('.ant-collapse-item');
    if (!panel) throw new Error('no panel');
    await userEvent.click(within(panel).getByRole('button', { name: 'Revert to default' }));
    expect(options()['toggle_icon']).toEqual({ background_color: 'var(--toggle-color)', color: 'var(--text-color)' });
    await userEvent.click(screen.getByText('Field formatting'));
    await userEvent.click(screen.getByRole('combobox', { name: /Select field/ }));
    expect(screen.getByTitle('units_sold')).toBeInTheDocument();
    expect(screen.queryByTitle('country')).not.toBeInTheDocument();
  });

  it("turns a pivot table's total row off, and gives its grid the total and header lines", async () => {
    renderPanel({ widget: sent.pivot_table });
    expect(screen.getByText('Collapsed And Expanded')).toBeInTheDocument();
    const totalTab = screen.getByText('Total');
    await userEvent.click(totalTab);
    const panel = totalTab.closest<HTMLElement>('.ant-collapse-item');
    if (!panel) throw new Error('no panel');
    await userEvent.click(within(panel).getByRole('switch', { name: 'Show total' }));
    expect(options()['total']).toMatchObject({ enabled: false, label: { text: 'Total' } });
    await userEvent.click(screen.getByText('Grid'));
    expect(screen.getAllByRole('switch', { name: 'Total' })).toHaveLength(2);
  });

  it("applies a pivot table column's formatting to the total", async () => {
    renderPanel({ widget: sent.pivot_table });
    await userEvent.click(screen.getByText('Field formatting'));
    await userEvent.click(screen.getByRole('switch', { name: 'Apply to total' }));
    const [formatting] = Object.values(options()['field_formatting'] ?? {});
    expect(formatting).toMatchObject({ apply_totals: true, background_color: '#fff', align: 'left' });
  });

  it('has no Apply to total on a flatten table, which has no total row', async () => {
    renderPanel({ widget: sent.table });
    await userEvent.click(screen.getByText('Field formatting'));
    expect(screen.getByRole('switch', { name: 'Apply to values' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Apply to total' })).not.toBeInTheDocument();
  });

  it('colors a text column by another field of its table, stored as the server reads it', async () => {
    const field = { class_name: 'table_field', db_name: 'sample_v2', tbl_name: 'sales', field_name: 'units_sold', field_type: 'int32' };
    const units: FieldNode = { kind: 'field', key: 'units', title: 'units_sold', type: 'int32', role: 'column', dropped: { field, columnName: 'units_sold', tableName: 'sales' } };
    render(
      <BuilderProvider start={{ widget: sent.table }} controls={[]}>
        <FieldChoicesContext value={[{ key: 'sales', title: 'sales', items: [units] }]}>
          <SettingsPanel response={undefined} themeColors={[]} />
        </FieldChoicesContext>
        <Probe />
      </BuilderProvider>
    );
    await userEvent.click(screen.getByText('Conditional formatting'));
    await userEvent.click(screen.getByRole('switch', { name: 'Background color' }));
    expect(screen.queryByRole('combobox', { name: /^Summarization/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(options()['conditional_formatting']?.['region']).toMatchObject({ background_color: { enabled: true, format_type: 'scale', base_on_field: field, summarization: 'select' } });
    // antd keeps a panel's last content while it is still opening.
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Background color' })).toBeChecked());
  });

  it("saves a filter's selection in the preview as its default, and resets it", async () => {
    const widget = stored.widgets.find(item => item.id === 39);
    if (!widget) throw new Error('no tab filter');
    renderPanel({ widget }, { selected_value: ['Asia'] });
    await userEvent.click(screen.getByRole('button', { name: "Use the preview's selection" }));
    expect(options()['default']).toMatchObject({ setting: { value: ['Asia'], conditions: { class_name: 'in', possible_values: ['Asia'] } } });
    expect(screen.getByText('Asia')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(options()['default']).toMatchObject({ setting: null });
  });

  it('gives a dropdown no tab look', () => {
    renderPanel(ChartType.DropDown);
    expect(screen.getByText('Tab controls')).toBeInTheDocument();
    expect(screen.queryByText('Search box')).not.toBeInTheDocument();
  });

  describe('a slicer without a column', () => {
    it('has its own ends and no comparisons', () => {
      renderPanel(ChartType.SlicerFilter);
      expect(screen.getByRole('switch', { name: 'Use with date' })).not.toBeChecked();
      expect(screen.getByRole('spinbutton', { name: /^Min/ })).toHaveValue('0');
      expect(screen.getByRole('spinbutton', { name: /^Max/ })).toHaveValue('1000000');
      expect(screen.getByRole('spinbutton', { name: /^Step/ })).toHaveValue('1');
      expect(screen.getByText('Default comparison')).toBeInTheDocument();
      expect(screen.queryByText('From')).not.toBeInTheDocument();
      expect(screen.queryByText('To')).not.toBeInTheDocument();
    });

    it("keeps v1's comparisons once it has a column", () => {
      renderPanel({ widget: sent.slicer });
      expect(screen.getByText('From')).toBeInTheDocument();
      expect(screen.getByText('To')).toBeInTheDocument();
      expect(screen.queryByText('Use with date')).not.toBeInTheDocument();
      expect(screen.queryByText('Min')).not.toBeInTheDocument();
      expect(screen.queryByText('Max')).not.toBeInTheDocument();
    });

    it('pulls the max along with a higher min', async () => {
      renderPanel(ChartType.SlicerFilter);
      const min = screen.getByRole('spinbutton', { name: /^Min/ });
      await userEvent.clear(min);
      await userEvent.type(min, '2000000{Enter}');
      expect(options()).toMatchObject({ from: { value: 2000000 }, to: { value: 2000000 } });
      expect(screen.getByRole('spinbutton', { name: /^Max/ })).toHaveValue('2000000');
    });

    it.each(['0', '-5'])('turns a step of %s into 1, and shows it', async step => {
      renderPanel(ChartType.SlicerFilter);
      const type = async (text: string) => {
        const field = screen.getByRole('spinbutton', { name: /^Step/ });
        await userEvent.clear(field);
        await userEvent.type(field, `${text}{Enter}`);
      };
      await type('5');
      expect(options()['step']).toBe(5);
      await type(step);
      expect(options()['step']).toBe(1);
      await type(step);
      expect(options()['step']).toBe(1);
      expect(screen.getByRole('spinbutton', { name: /^Step/ })).toHaveValue('1');
    });

    it('swaps the numbers for dates, and drops the default saved for the numbers', async () => {
      renderPanel(ChartType.SlicerFilter, { min_value: ['10'], max_value: ['20'] });
      await userEvent.click(screen.getByRole('button', { name: "Use the preview's selection" }));
      expect(options()['default']).toMatchObject({ setting: { value: ['10', '20'] } });

      await userEvent.click(screen.getByRole('switch', { name: 'Use with date' }));

      const year = new Date().getFullYear();
      expect(options()).toMatchObject({ dynamic_settings: { is_number: false }, from: { value: new Date(year, 0, 1).getTime() }, default: { setting: null } });
      for (const absent of ['Step', 'Min', 'Max']) expect(screen.queryByText(absent)).not.toBeInTheDocument();
      const [start, end] = screen.getAllByPlaceholderText(/date/i);
      expect(start).toHaveValue(`${year}-01-01`);
      expect(end).not.toHaveValue('');

      await userEvent.click(screen.getByRole('switch', { name: 'Use with date' }));
      expect(options()).toMatchObject({ dynamic_settings: { is_number: true }, from: { value: 0 }, to: { value: 1000000 } });
    });

    it('stores picked dates as whole days and shows the same days', async () => {
      renderPanel(ChartType.SlicerFilter);
      await userEvent.click(screen.getByRole('switch', { name: 'Use with date' }));
      const [start, end] = screen.getAllByPlaceholderText(/date/i);
      if (!start || !end) throw new Error('no dates');
      await userEvent.click(start);
      await userEvent.clear(start);
      await userEvent.type(start, '2025-02-03{Enter}');
      await userEvent.clear(end);
      await userEvent.type(end, '2025-02-28{Enter}');
      expect(options()).toMatchObject({
        from: { value: new Date(2025, 1, 3).getTime() },
        to: { value: new Date(2025, 1, 28, 23, 59, 59, 999).getTime() }
      });
      expect(start).toHaveValue('2025-02-03');
      expect(end).toHaveValue('2025-02-28');
    });
  });
});
