import { get } from 'lodash-es';
import { describe, expect, it } from 'vitest';
import { asRecord, type JsonObject } from '@/core/json/json';
import { ChartType } from '@/core/chart-builder/chartType';
import { defaultVizOptions, vizTitleOf } from '@/core/chart-builder/defaultVizOptions';
import type { FunctionData } from '@/core/chart-builder/FunctionData';
import { applyVizChanges } from '@/core/chart-builder/vizChanges';
import { toQueryRequestJson } from '@/core/query/QueryRequest';
import stored from '@/core/chart-builder/builder.fixture.json';
import storedDashboard from '@/core/dashboard/dashboard.fixture.json';
import {
  builderExtraDataOf,
  builderReducer,
  builderSettingOf,
  builderStateOf,
  newBuilderState,
  tableSyncOf,
  type BuilderAction,
  type BuilderState,
  type DroppedField
} from './builderState.utils';

const field = (name: string, type: string): DroppedField => ({
  field: { class_name: 'table_field', db_name: 'sample_v2', tbl_name: 'sales', field_name: name, field_type: type },
  columnName: name,
  tableName: 'sales'
});

const region = field('region', 'string');
const revenue = field('total_revenue', 'double');

const run = (state: BuilderState, ...actions: BuilderAction[]) => actions.reduce(builderReducer, state);

const insert = (zoneId: string, dropped: DroppedField, index = 0): BuilderAction => ({ type: 'drop', drop: { type: 'insert', zoneId, index }, field: dropped });

const items = (state: BuilderState, zone: string): readonly FunctionData[] => state.data.configs[zone] ?? [];

const column = () => run(newBuilderState(ChartType.Column), insert('x_axis', region), insert('y_axis', revenue));

const storedWidget = (id: number): JsonObject => {
  const widget = stored.widgets.find(item => item.id === id);
  if (!widget) throw new Error(`no widget ${id}`);
  return widget;
};

describe('newBuilderState', () => {
  it("starts empty with the type's default options and no setting", () => {
    const state = newBuilderState(ChartType.Pie);
    expect(state.data).toEqual({ chartType: ChartType.Pie, configs: {}, filters: {} });
    expect(state.options).toEqual(defaultVizOptions(ChartType.Pie));
    expect(builderSettingOf(state)).toBeUndefined();
  });

  it('has no options for a type v2 does not build', () => {
    expect(newBuilderState('gauge').options).toEqual({});
  });
});

describe('builderStateOf', () => {
  it('opens a stored chart on its setting and gives its extra_data back unchanged', () => {
    const widget = storedWidget(31);
    const state = builderStateOf(widget);
    expect(state.data.chartType).toBe(ChartType.Column);
    expect(builderSettingOf(state)).toStrictEqual(widget['setting']);
    expect(builderExtraDataOf(state)).toStrictEqual(widget['extra_data']);
  });

  it('keeps the stored setting of a chart without builder data until the zones change', () => {
    const widget = asRecord(storedDashboard.widgets.find(item => item.class_name === 'chart_v3'));
    const state = builderStateOf(widget);
    expect(state.data.configs).toEqual({});
    expect(builderSettingOf(state)).toStrictEqual(widget['setting']);
    expect(builderSettingOf(run(state, insert('value', revenue)))).not.toEqual(widget['setting']);
  });

  it('shows option changes on the stored setting without rebuilding it', () => {
    const widget = storedWidget(36);
    const setting = asRecord(widget['setting']);
    const state = run(builderStateOf(widget), { type: 'vizChanges', changes: { 'title.text': 'Profit' } });
    expect(state.touched).toBe(false);
    expect(builderSettingOf(state)).toStrictEqual({ ...setting, options: applyVizChanges(asRecord(setting['options']), { 'title.text': 'Profit' }) });
    expect(vizTitleOf(state.options)).toBe('Profit');
  });

  describe("with a stored table's conditional formatting", () => {
    const profit = field('total_profit', 'double').field;
    const v1Formatter = { name: 'totalRevenueBackground', function: { class_name: 'sum', field: profit }, formatter_key: 'totalRevenue_background' };
    const scale = { enabled: true, format_type: 'scale', base_on_field: profit, summarization: 'sum', scale: { min: { color: '#fff' } } };
    const setting: JsonObject = {
      class_name: 'table_chart_setting',
      columns: [
        { name: 'region', function: { class_name: 'group', field: region.field } },
        { name: 'total_revenue', function: { class_name: 'sum', field: revenue.field } }
      ],
      formatters: [v1Formatter],
      sorts: [],
      filters: [],
      options: { class_name: 'table_chart_setting', options: { conditional_formatting: { total_revenue: { label: 'total_revenue', background_color: scale } } } }
    };
    const opened = builderStateOf({ setting });
    const change = (state: BuilderState, path: string, value: unknown) =>
      run(state, { type: 'vizChanges', changes: { [`conditionalFormatting.totalRevenue.backgroundColor.${path}`]: value } });

    it('builds the formatters again when only the formatting changes, and touches nothing else', () => {
      const state = change(opened, 'summarization', 'max');
      const { formatters, options: _options, ...rest } = asRecord(builderSettingOf(state));
      expect(formatters).toMatchObject([{ name: '__formatter_0__', function: { class_name: 'max', field: profit }, formatter_key: 'totalRevenue_background' }]);
      expect(rest).toEqual({ class_name: setting['class_name'], columns: setting['columns'], sorts: [], filters: [] });
      expect(state.touched).toBe(false);
    });

    it("keeps v1's while anything else changes", () => {
      expect(builderSettingOf(opened)).toStrictEqual(setting);
      const titled = run(opened, { type: 'vizChanges', changes: { 'title.text': 'Profit' } });
      expect(builderSettingOf(titled)?.['formatters']).toEqual([v1Formatter]);
    });

    it('asks for the same data when only a color changes', () => {
      const requestOf = (state: BuilderState) => toQueryRequestJson({ setting: asRecord(builderSettingOf(state)) });
      const red = change(opened, 'scale.min.color', '#f00');
      const blue = change(red, 'scale.min.color', '#00f');
      expect(builderSettingOf(blue)).not.toEqual(builderSettingOf(red));
      expect(requestOf(blue)).toEqual(requestOf(red));
    });
  });
});

describe('drop', () => {
  it("adds a tree column with the zone's default function and builds the setting once the zones are filled", () => {
    const state = column();
    expect(items(state, 'x_axis')).toMatchObject([{ id: 1, functionFamily: 'Group By', name: 'region', sorting: 'Unsorted' }]);
    expect(items(state, 'y_axis')).toMatchObject([{ id: 2, functionFamily: 'Aggregation', functionType: 'Sum' }]);
    expect(builderSettingOf(state)).toMatchObject({ class_name: 'series_chart_setting', x_axis: { name: 'region' }, y_axis: [{ name: 'total_revenue' }] });
  });

  it('sorts a column dropped into Sorting ascending', () => {
    expect(items(run(column(), insert('sorting', revenue)), 'sorting')).toMatchObject([{ id: 3, sorting: 'Ascending' }]);
  });

  it("replaces a full single-item zone's item, keeping its id", () => {
    const state = run(column(), { type: 'drop', drop: { type: 'replace', zoneId: 'x_axis', index: 0 }, field: field('country', 'string') });
    expect(items(state, 'x_axis').map(item => [item.id, item.name])).toEqual([[1, 'country']]);
  });

  it('keeps the function of the replaced item for the same kind of column only', () => {
    const pie = run(newBuilderState(ChartType.Pie), insert('value', revenue));
    const [sum] = items(pie, 'value');
    if (!sum) throw new Error('no item');
    const averaged = run(pie, { type: 'updateItem', zone: 'value', item: { ...sum, functionType: 'Average' } });
    const replace = { type: 'replace', zoneId: 'value', index: 0 } as const;
    expect(items(run(averaged, { type: 'drop', drop: replace, field: field('total_profit', 'double') }), 'value')).toMatchObject([{ name: 'total_profit', functionType: 'Average' }]);
    expect(items(run(averaged, { type: 'drop', drop: replace, field: region }), 'value')).toMatchObject([{ name: 'region', functionType: 'Count all' }]);
  });

  it('adds a chart control as a dynamic item', () => {
    const data = { id: 50, display_name: 'Group by', chart_info_type: 'FunctionController' };
    const control: DroppedField = { field: { class_name: 'chart_control_field', control_data: data }, columnName: 'Group by', tableName: '', dynamicFunction: data };
    expect(items(run(newBuilderState(ChartType.Column), insert('x_axis', control)), 'x_axis')).toMatchObject([{ functionFamily: 'Dynamic', dynamicFunction: data }]);
  });

  it('changes a control for another', () => {
    const control = (id: number, title: string): DroppedField => {
      const data = { id, display_name: title, chart_info_type: 'FunctionController' };
      return { field: { class_name: 'chart_control_field', control_data: data }, columnName: title, tableName: '', dynamicFunction: data };
    };
    const added = run(newBuilderState(ChartType.Column), insert('x_axis', region), insert('sorting', control(50, 'Group by')));
    const [before] = items(added, 'sorting');
    const state = run(added, { type: 'changeItemField', zone: 'sorting', id: before?.id ?? 0, field: control(60, 'Split by') });
    expect(items(state, 'sorting')).toMatchObject([{ id: before?.id, name: 'Split by', functionFamily: 'Dynamic', sorting: 'Ascending', dynamicFunction: { id: 60 } }]);
  });

  it('reorders inside a zone, keeping the items', () => {
    const state = run(column(), insert('y_axis', field('total_profit', 'double'), 1), { type: 'drop', drop: { type: 'reorder', zoneId: 'y_axis', from: 1, to: 0 } });
    expect(items(state, 'y_axis').map(item => [item.id, item.name])).toEqual([
      [3, 'total_profit'],
      [2, 'total_revenue']
    ]);
  });

  it('moves an item to another zone with a new id and that zone sorting, or copies it', () => {
    const moved = run(column(), { type: 'drop', drop: { type: 'transfer', mode: 'move', from: { zoneId: 'x_axis', index: 0 }, to: { zoneId: 'legend_optional', index: 0 } } });
    expect(items(moved, 'x_axis')).toEqual([]);
    expect(items(moved, 'legend_optional')).toMatchObject([{ id: 3, name: 'region', functionFamily: 'Group By', sorting: 'Unsorted' }]);

    const copied = run(column(), { type: 'drop', drop: { type: 'transfer', mode: 'copy', from: { zoneId: 'y_axis', index: 0 }, to: { zoneId: 'sorting', index: 0 } } });
    expect(items(copied, 'y_axis')).toHaveLength(1);
    expect(items(copied, 'sorting')).toMatchObject([{ id: 3, functionType: 'Sum', sorting: 'Ascending' }]);
  });

  it('ignores a tree drop without its column and a drop into a zone the type lacks', () => {
    const state = column();
    expect(run(state, { type: 'drop', drop: { type: 'insert', zoneId: 'x_axis', index: 0 } })).toBe(state);
    expect(run(state, insert('columns', region))).toBe(state);
  });
});

describe('updateItem and removeItem', () => {
  it('replaces an item by id and leaves unknown ids alone', () => {
    const state = column();
    const [sum] = items(state, 'y_axis');
    if (!sum) throw new Error('no item');
    const updated = run(state, { type: 'updateItem', zone: 'y_axis', item: { ...sum, functionType: 'Average' } });
    expect(items(updated, 'y_axis')).toMatchObject([{ id: 2, functionType: 'Average' }]);
    expect(run(state, { type: 'updateItem', zone: 'y_axis', item: { ...sum, id: 99 } })).toBe(state);
  });

  it('makes the other table columns follow one that stops grouping', () => {
    const table = run(newBuilderState(ChartType.Table), insert('columns', region), insert('columns', revenue, 1));
    const [first] = items(table, 'columns');
    if (!first) throw new Error('no item');
    const grouped = run(table, { type: 'updateItem', zone: 'columns', item: { ...first, functionFamily: 'Group By' } });
    expect(items(grouped, 'columns').map(item => item.functionFamily)).toEqual(['Group By', 'Group By']);
  });

  it("drops a removed collapse table column's formatting, and all conditional formatting when the columns stop grouping", () => {
    const formatted = (state: BuilderState) =>
      ({ ...state, options: applyVizChanges(state.options, { 'fieldFormatting.totalRevenue.precision': 3, 'conditionalFormatting.totalRevenue.dataBar.enabled': true }) });
    const table = formatted(run(newBuilderState(ChartType.CollapseTable), insert('columns', region), insert('columns', revenue, 1)));
    const removed = run(table, { type: 'removeItem', zone: 'columns', id: 2 });
    expect(asRecord(removed.options['options'])).not.toHaveProperty('field_formatting.total_revenue');
    expect(asRecord(removed.options['options'])).not.toHaveProperty('conditional_formatting.total_revenue');
    expect(removed.latest?.options).toBe(removed.options);
    const [first] = items(table, 'columns');
    if (!first) throw new Error('no item');
    const listed = run(table, { type: 'updateItem', zone: 'columns', item: { ...first, functionFamily: 'None' } });
    expect(asRecord(listed.options['options'])).not.toHaveProperty('conditional_formatting');
    expect(asRecord(listed.options['options'])).toHaveProperty('field_formatting.total_revenue.precision', 3);
  });

  it('removes an item, and does nothing for an unknown one', () => {
    const state = column();
    expect(items(run(state, { type: 'removeItem', zone: 'x_axis', id: 1 }), 'x_axis')).toEqual([]);
    expect(run(state, { type: 'removeItem', zone: 'x_axis', id: 9 })).toBe(state);
    expect(run(state, { type: 'removeItem', zone: 'nowhere', id: 1 })).toBe(state);
  });
});

describe('changeItemField', () => {
  it('keeps the function for the same kind of column, taking its name', () => {
    const state = run(column(), { type: 'changeItemField', zone: 'y_axis', id: 2, field: field('total_profit', 'double') });
    expect(items(state, 'y_axis')).toMatchObject([{ id: 2, name: 'total_profit', columnName: 'total_profit', functionFamily: 'Aggregation', functionType: 'Sum' }]);
  });

  it("takes the zone's default for another kind", () => {
    const state = run(column(), { type: 'changeItemField', zone: 'y_axis', id: 2, field: region });
    expect(items(state, 'y_axis')).toMatchObject([{ id: 2, name: 'region', functionFamily: 'Aggregation', functionType: 'Count all' }]);
  });

  it('ignores an unknown item', () => {
    const state = column();
    expect(run(state, { type: 'changeItemField', zone: 'y_axis', id: 9, field: region })).toBe(state);
    expect(run(state, { type: 'changeItemField', zone: 'nowhere', id: 2, field: region })).toBe(state);
  });
});

describe("a column's conditional formatting", () => {
  const TABLES = [
    [ChartType.PivotTable, 'rows', 'values'],
    [ChartType.CollapseTable, 'columns', 'columns'],
    [ChartType.Table, 'columns', 'columns']
  ] as const;
  const inTable = (dropped: DroppedField, tableName: string): DroppedField => ({ ...dropped, field: { ...dropped.field, tbl_name: tableName }, tableName });
  const scale = (base: DroppedField, summarization = 'sum') => ({ enabled: true, formatType: 'scale', baseOnField: base.field, summarization });
  const formatted = (chartType: string, rows: string, values: string, base = revenue, summarization = 'sum') => {
    const state = run(newBuilderState(chartType), insert(rows, region), insert(values, revenue, 1));
    const sum = itemOf(state, values, 'total_revenue');
    return run(
      state,
      { type: 'updateItem', zone: rows, item: { ...itemOf(state, rows, 'region'), functionFamily: 'Group By', functionType: '' } },
      { type: 'updateItem', zone: values, item: { ...sum, functionFamily: 'Aggregation', functionType: 'Sum' } },
      { type: 'vizChanges', changes: { 'conditionalFormatting.totalRevenue.backgroundColor': scale(base, summarization) } }
    );
  };
  const itemOf = (state: BuilderState, zone: string, name: string): FunctionData => {
    const found = items(state, zone).find(item => item.name === name);
    if (!found) throw new Error(`no ${name}`);
    return found;
  };
  const formattersOf = (state: BuilderState) => builderSettingOf(state)?.['formatters'];
  const backgroundOf = (state: BuilderState) => get(state.options, 'options.conditional_formatting.total_revenue.background_color');

  it.each(TABLES)("follows the column's function in a %s", (chartType, rows, values) => {
    const state = formatted(chartType, rows, values);
    expect(formattersOf(state)).toEqual([]);
    const averaged = run(state, { type: 'updateItem', zone: values, item: { ...itemOf(state, values, 'total_revenue'), functionType: 'Average' } });
    expect(backgroundOf(averaged)).toMatchObject({ enabled: true, summarization: 'avg' });
    expect(formattersOf(averaged)).toEqual([]);
    expect(averaged.latest?.options).toBe(averaged.options);
  });

  it('follows it through listed rows, by whichever item was changed', () => {
    const state = formatted(ChartType.Table, 'columns', 'columns');
    const listed = run(state, { type: 'updateItem', zone: 'columns', item: { ...itemOf(state, 'columns', 'region'), functionFamily: 'None', functionType: '' } });
    expect(backgroundOf(listed)).toMatchObject({ summarization: 'select' });
    const averaged = run(listed, { type: 'updateItem', zone: 'columns', item: { ...itemOf(listed, 'columns', 'total_revenue'), functionFamily: 'Aggregation', functionType: 'Average' } });
    expect(backgroundOf(averaged)).toMatchObject({ summarization: 'avg' });
    expect(formattersOf(averaged)).toEqual([]);
  });

  it('keeps a function that was picked', () => {
    const state = formatted(ChartType.PivotTable, 'rows', 'values', revenue, 'max');
    const averaged = run(state, { type: 'updateItem', zone: 'values', item: { ...itemOf(state, 'values', 'total_revenue'), functionType: 'Average' } });
    expect(averaged.options).toBe(state.options);
    expect(formattersOf(averaged)).toMatchObject([{ function: { class_name: 'max' } }]);
  });

  it.each(TABLES)('moves to the same column of another table in a %s, and asks for nothing of the old one', (chartType, rows, values) => {
    const state = formatted(chartType, rows, values);
    const next = inTable(revenue, 'sales_2024');
    const { id } = itemOf(state, values, 'total_revenue');
    const moved = run(state, { type: 'changeItemField', zone: values, id, field: next });
    expect(backgroundOf(moved)).toMatchObject({ enabled: true, base_on_field: next.field, summarization: 'sum' });
    expect(formattersOf(moved)).toEqual([]);
    expect(moved.latest?.options).toBe(moved.options);

    const profit = field('total_profit', 'double');
    const inTwoSteps = run(state, { type: 'changeItemField', zone: values, id, field: profit }, { type: 'changeItemField', zone: values, id, field: next });
    expect(backgroundOf(inTwoSteps)).toBeUndefined();
    expect(formattersOf(inTwoSteps)).toEqual([]);
  });

  it.each(TABLES)('moves with a field dropped onto the item in a %s', (chartType, rows, values) => {
    const state = formatted(chartType, rows, values);
    const index = items(state, values).findIndex(item => item.name === 'total_revenue');
    const replace = (dropped: DroppedField): BuilderAction => ({ type: 'drop', drop: { type: 'replace', zoneId: values, index }, field: dropped });
    const next = inTable(revenue, 'sales_2024');
    expect(backgroundOf(run(state, replace(next)))).toMatchObject({ base_on_field: next.field });
    expect(backgroundOf(run(state, replace(field('total_profit', 'double'))))).toBeUndefined();
    expect(backgroundOf(run(state, replace(inTable(field('total_revenue', 'string'), 'sales_2024'))))).toBeUndefined();
  });

  describe('shared by a second column of the same name', () => {
    /** The formatted chart with the column dropped in again, as the same sum. */
    const doubled = (chartType: string, rows: string, values: string) => {
      const state = formatted(chartType, rows, values);
      const added = run(state, insert(values, revenue, items(state, values).length));
      const second = { ...(items(added, values).at(-1) as FunctionData), functionFamily: 'Aggregation', functionType: 'Sum' };
      return { state: run(added, { type: 'updateItem', zone: values, item: second }), second };
    };

    it.each(TABLES)('stays with the first in a %s when the second changes function and name', (chartType, rows, values) => {
      const { state, second } = doubled(chartType, rows, values);
      const average = { ...second, functionType: 'Average' };
      const renamed = run(state, { type: 'updateItem', zone: values, item: average }, { type: 'updateItem', zone: values, item: { ...average, name: 'Average revenue' } });
      expect(backgroundOf(renamed)).toMatchObject({ enabled: true, summarization: 'sum' });
      expect(formattersOf(renamed)).toEqual([]);
    });

    it.each(TABLES)('stays with the first in a %s when the second takes the same column of another table', (chartType, rows, values) => {
      const { state, second } = doubled(chartType, rows, values);
      for (const type of ['double', 'string']) {
        const next = inTable(field('total_revenue', type), 'sales_2024');
        const moved = run(state, { type: 'changeItemField', zone: values, id: second.id, field: next });
        const item = items(moved, values).find(({ id }) => id === second.id) as FunctionData;
        const renamed = run(moved, { type: 'updateItem', zone: values, item: { ...item, name: 'Revenue 2024' } });
        expect(backgroundOf(renamed)).toMatchObject({ enabled: true, base_on_field: revenue.field, summarization: 'sum' });
        expect(formattersOf(renamed)).toEqual([]);
      }
    });
  });

  it.each(TABLES)('does not come back in a %s for a column that takes the name its own had before a rename', (chartType, rows, values) => {
    const state = formatted(chartType, rows, values);
    const sum = itemOf(state, values, 'total_revenue');
    const renamed = run(state, { type: 'updateItem', zone: values, item: { ...sum, name: 'Rev' } });
    const next = inTable(revenue, 'sales_2024');
    const moved = run(renamed, { type: 'changeItemField', zone: values, id: sum.id, field: next });
    expect(items(moved, values).map(item => item.name)).toContain('total_revenue');
    expect(backgroundOf(moved)).toBeUndefined();
    expect(formattersOf(moved)).toEqual([]);
  });

  it('stays on another field when the column moves', () => {
    const profit = field('total_profit', 'double');
    const state = formatted(ChartType.PivotTable, 'rows', 'values', profit);
    const moved = run(state, { type: 'changeItemField', zone: 'values', id: itemOf(state, 'values', 'total_revenue').id, field: inTable(revenue, 'sales_2024') });
    expect(moved.options).toBe(state.options);
  });

  describe('once a table changed', () => {
    const sales = { dbName: 'sample_v2', name: 'sales' };
    const profit = field('total_profit', 'double');
    const inSchema = (name: string, type: string) => ({ name, displayName: name, type });
    const schema = { ...sales, columns: [inSchema('region', 'string'), inSchema('total_revenue', 'double')] };

    it.each(TABLES)('is switched off in a %s when the field it reads is gone, and counts as removed', (chartType, rows, values) => {
      const state = formatted(chartType, rows, values, profit);
      expect(formattersOf(state)).toHaveLength(1);
      const { state: synced, removed } = tableSyncOf(state, sales, schema);
      expect(removed).toBe(1);
      expect(backgroundOf(synced)).toMatchObject({ enabled: false, base_on_field: profit.field });
      expect(formattersOf(synced)).toEqual([]);
      expect(synced.data).toBe(state.data);
      expect(run(state, { type: 'syncTable', table: sales, schema })).toEqual(synced);
    });

    const edited = formatted(ChartType.PivotTable, 'rows', 'values', profit);
    const setting = asRecord(builderSettingOf(edited));
    const opened = builderStateOf({ setting: { ...setting, by_hand: true }, extra_data: builderExtraDataOf(edited) });

    it('leaves an unedited chart on its stored setting, with only its formatting changed', () => {
      expect(tableSyncOf(opened, sales, { ...schema, columns: [...schema.columns, inSchema('total_profit', 'double')] })).toEqual({ state: opened, removed: 0 });
      const { state: synced } = tableSyncOf(opened, sales, schema);
      expect(synced.touched).toBe(false);
      expect(builderSettingOf(synced)).toEqual({ ...setting, by_hand: true, options: synced.options, formatters: [] });
    });

    it('is also off when switching back to the chart type that has it', () => {
      const state = run(opened, { type: 'chartType', chartType: ChartType.Pie });
      const { state: synced, removed } = tableSyncOf(state, sales, schema);
      expect(removed).toBe(0);
      expect(synced.options).toBe(state.options);
      expect(backgroundOf(run(synced, { type: 'chartType', chartType: ChartType.PivotTable }))).toMatchObject({ enabled: false });
    });

    it('counts a column that goes with the formatting on it once', () => {
      const state = formatted(ChartType.PivotTable, 'rows', 'values');
      expect(tableSyncOf(state, sales, { ...schema, columns: [inSchema('region', 'string')] })).toMatchObject({ removed: 1 });
    });

    it('counts them all in a chart without builder data, which keeps its stored setting', () => {
      const made = builderStateOf({ setting, extra_data: { ...builderExtraDataOf(edited), configs: {} } });
      const { state: synced, removed } = tableSyncOf(made, sales, schema);
      expect(removed).toBe(1);
      expect(builderSettingOf(synced)).toEqual({ ...setting, options: synced.options, formatters: [] });
    });

    it('gives the state back when nothing it uses changed', () => {
      const state = formatted(ChartType.PivotTable, 'rows', 'values');
      expect(tableSyncOf(state, sales, schema).state).toBe(state);
    });
  });
});

describe('chartType', () => {
  it('moves the zones across and keeps the title', () => {
    const titled = run(column(), { type: 'vizChanges', changes: { 'title.text': 'Revenue' } });
    const pie = run(titled, { type: 'chartType', chartType: ChartType.Pie });
    expect(Object.fromEntries(Object.entries(pie.data.configs).map(([key, list]) => [key, list.map(item => item.id)]))).toEqual({ legend: [1], value: [2], sorting: [] });
    expect(pie.options['class_name']).toBe('highcharts_pie_chart_setting');
    expect(vizTitleOf(pie.options)).toBe('Revenue');
  });

  it('gives the latest edit back when switching back to its type', () => {
    const state = column();
    const back = run(state, { type: 'chartType', chartType: ChartType.Pie }, { type: 'chartType', chartType: ChartType.Column });
    expect(back.data.configs).toBe(state.data.configs);
    expect(back.options).toBe(state.options);
  });

  it('starts from empty zones before any edit', () => {
    const state = run(newBuilderState(ChartType.Column), { type: 'chartType', chartType: ChartType.Number });
    expect(state.data.configs).toEqual({});
    expect(state.options['class_name']).toBe('number_chart_setting');
  });

  it('ignores the same type and a type v2 does not build', () => {
    const state = column();
    expect(run(state, { type: 'chartType', chartType: ChartType.Column })).toBe(state);
    expect(run(state, { type: 'chartType', chartType: 'gauge' })).toBe(state);
  });

  it('leaves out the sorting and filters of a type without those zones', () => {
    const sorted = run(newBuilderState(ChartType.Column), insert('sorting', revenue), { type: 'addCondition', field: region });
    const slicer = run(sorted, { type: 'chartType', chartType: ChartType.SlicerFilter });
    expect(slicer.data.configs['sorting']).toHaveLength(1);
    expect(builderSettingOf(slicer)).toMatchObject({ class_name: 'input_control_chart_setting', sorts: [], filters: [] });
  });
});

describe('conditions', () => {
  const withRegion = () => run(column(), { type: 'addCondition', field: region });

  it('adds a field as a new or-group, then into an and-group', () => {
    const state = run(withRegion(), { type: 'addCondition', field: revenue }, { type: 'addCondition', field: region, groupId: 1 });
    expect(Object.fromEntries(Object.entries(state.data.filters).map(([key, group]) => [key, group.map(condition => [condition.id, condition.subType])]))).toEqual({
      '1': [
        [1, 'in'],
        [3, 'in']
      ],
      '2': [[2, 'equal']]
    });
  });

  it('updates a condition in its group, or adds it there', () => {
    const state = withRegion();
    const condition = state.data.filters['1']?.[0];
    if (!condition) throw new Error('no condition');
    const updated = run(state, { type: 'updateCondition', condition: { ...condition, allValues: ['Asia'] } });
    expect(builderSettingOf(updated)?.['filters']).toEqual([{ class_name: 'and', conditions: [{ class_name: 'in', possible_values: ['Asia'], field: region.field }] }]);
    const added = run(state, { type: 'updateCondition', condition: { ...condition, id: 5, groupId: 8 } });
    expect(Object.keys(added.data.filters)).toEqual(['1', '8']);
  });

  it('adds a condition at an index of its group', () => {
    const state = run(withRegion(), { type: 'addCondition', field: revenue, groupId: 1, index: 0 });
    expect(state.data.filters['1']?.map(condition => condition.id)).toEqual([2, 1]);
  });

  it('moves a condition to another group, dropping its emptied group', () => {
    const state = run(withRegion(), { type: 'addCondition', field: revenue });
    const moved = run(state, { type: 'moveCondition', from: { groupId: 2, index: 0 }, to: { groupId: 1, index: 0 } });
    expect(Object.keys(moved.data.filters)).toEqual(['1']);
    expect(moved.data.filters['1']?.map(condition => [condition.id, condition.groupId])).toEqual([
      [2, 1],
      [1, 1]
    ]);
  });

  it('moves a condition into a new group', () => {
    const state = run(withRegion(), { type: 'addCondition', field: revenue, groupId: 1 });
    const moved = run(state, { type: 'moveCondition', from: { groupId: 1, index: 1 }, to: { index: 0 } });
    expect(Object.fromEntries(Object.entries(moved.data.filters).map(([key, group]) => [key, group.map(condition => [condition.id, condition.groupId])]))).toEqual({
      '1': [[1, 1]],
      '2': [[2, 2]]
    });
  });

  it('reorders a condition inside its group', () => {
    const state = run(withRegion(), { type: 'addCondition', field: revenue, groupId: 1 });
    const moved = run(state, { type: 'moveCondition', from: { groupId: 1, index: 1 }, to: { groupId: 1, index: 0 } });
    expect(moved.data.filters['1']?.map(condition => condition.id)).toEqual([2, 1]);
  });

  it('keeps the condition on a column of the same kind', () => {
    const state = withRegion();
    const condition = state.data.filters['1']?.[0];
    if (!condition) throw new Error('no condition');
    const valued = run(state, { type: 'updateCondition', condition: { ...condition, allValues: ['Asia'] } });
    const changed = run(valued, { type: 'changeConditionField', groupId: 1, id: 1, field: field('country', 'string') });
    expect(changed.data.filters['1']).toMatchObject([{ id: 1, columnName: 'country', allValues: ['Asia'], subType: 'in' }]);
  });

  it('starts the condition over on another kind of column', () => {
    const changed = run(withRegion(), { type: 'changeConditionField', groupId: 1, id: 1, field: revenue });
    expect(changed.data.filters['1']).toMatchObject([{ id: 1, groupId: 1, columnName: 'total_revenue', subType: 'equal', familyType: 'number', allValues: [] }]);
  });

  const control: DroppedField = { field: { class_name: 'chart_control_field', control_data: { id: 12 } }, columnName: 'Group by', tableName: '', dynamicFunction: { id: 12 } };

  it('adds a condition on a control without field, as a new group or into one', () => {
    const state = run(withRegion(), { type: 'addCondition', field: control }, { type: 'addCondition', field: control, groupId: 1, index: 0 });
    expect(state.data.filters['2']).toMatchObject([{ id: 2, groupId: 2, controlId: 12, field: {} }]);
    expect(state.data.filters['1']).toMatchObject([{ id: 3, groupId: 1, controlId: 12, field: {} }, { id: 1 }]);
  });

  it('gives the setting no filter and saves an empty field until one is picked', () => {
    const state = run(column(), { type: 'addCondition', field: control });
    expect(builderSettingOf(state)).toStrictEqual(builderSettingOf(column()));
    const [saved] = Object.values(asRecord(builderExtraDataOf(state)['filters'])).flat();
    expect(asRecord(saved)['control_id']).toBe(12);
    expect(asRecord(saved)['field']).toStrictEqual({});
    expect(builderStateOf({ setting: {}, extra_data: builderExtraDataOf(state) }).data).toEqual(state.data);
  });

  it.each([
    ['datetime', 'Date histogram', 'between', 'date_range'],
    ['double', 'number', 'equal', 'text'],
    ['string', 'string', 'in', 'multi_select']
  ])('keeps the control when a %s field is picked', (type, familyType, subType, currentInputType) => {
    const picked = field('picked', type);
    const state = run(column(), { type: 'addCondition', field: control }, { type: 'changeConditionField', groupId: 1, id: 1, field: picked });
    expect(state.data.filters['1']).toMatchObject([{ id: 1, controlId: 12, field: picked.field, columnName: 'picked', familyType, subType, currentInputType, allValues: [] }]);
  });

  it('keeps the control on another kind of column, without the values picked of it', () => {
    const picked = run(column(), { type: 'addCondition', field: control }, { type: 'changeConditionField', groupId: 1, id: 1, field: region });
    const condition = picked.data.filters['1']?.[0];
    if (!condition) throw new Error('no condition');
    const valued = run(picked, { type: 'updateCondition', condition: { ...condition, allValues: ['selected_value'], firstValue: 'selected_value' } });
    const changed = run(valued, { type: 'changeConditionField', groupId: 1, id: 1, field: field('order_date', 'datetime') });
    expect(changed.data.filters['1']).toMatchObject([
      { id: 1, controlId: 12, columnName: 'order_date', familyType: 'Date histogram', subType: 'between', currentInputType: 'date_range', allValues: [], firstValue: '', secondValue: '' }
    ]);
  });

  it('gives a condition without a control none on another kind of column', () => {
    const changed = run(withRegion(), { type: 'changeConditionField', groupId: 1, id: 1, field: revenue });
    expect(changed.data.filters['1']?.[0]).not.toHaveProperty('controlId');
  });

  it('ignores an unknown condition', () => {
    const state = withRegion();
    expect(run(state, { type: 'changeConditionField', groupId: 1, id: 5, field: revenue })).toBe(state);
  });

  it('ignores a move from a missing condition', () => {
    const state = withRegion();
    expect(run(state, { type: 'moveCondition', from: { groupId: 1, index: 3 }, to: { index: 0 } })).toBe(state);
  });

  it('removes a condition with its group once empty, and ignores unknown ones', () => {
    const state = withRegion();
    expect(run(state, { type: 'removeCondition', groupId: 1, id: 1 }).data.filters).toEqual({});
    expect(run(state, { type: 'removeCondition', groupId: 1, id: 7 })).toBe(state);
  });
});

describe('syncTable', () => {
  const sales = { dbName: 'sample_v2', name: 'sales' };

  it('drops the items and conditions of a dropped table, and the stored setting with them', () => {
    const state = run(column(), { type: 'addCondition', field: region });
    const synced = run({ ...state, touched: false, storedSetting: {} }, { type: 'syncTable', table: sales });
    expect(synced.data.configs).toEqual({ x_axis: [], y_axis: [] });
    expect(synced.data.filters).toEqual({});
    expect(synced.touched).toBe(true);
    expect(synced.latest?.configs).toEqual({ x_axis: [], y_axis: [] });
  });

  it('keeps the state when the table is not used', () => {
    const state = column();
    expect(run(state, { type: 'syncTable', table: { dbName: 'sample_v2', name: 'other' } })).toBe(state);
  });

  it('only touches the filters when no item changes', () => {
    const state = { ...run(newBuilderState(ChartType.Column), { type: 'addCondition', field: region }), touched: false };
    const synced = run(state, { type: 'syncTable', table: sales });
    expect(synced.data.filters).toEqual({});
    expect(synced.data.configs).toBe(state.data.configs);
    expect(synced.touched).toBe(true);
  });
});

describe('builderReducer', () => {
  it('does not change the state it is given', () => {
    const state = column();
    const snapshot = structuredClone(state);
    run(state, insert('legend_optional', region), { type: 'removeItem', zone: 'y_axis', id: 2 }, { type: 'addCondition', field: region }, { type: 'chartType', chartType: ChartType.Pie });
    expect(state).toEqual(snapshot);
  });
});
