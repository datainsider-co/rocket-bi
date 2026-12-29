import { describe, expect, it } from 'vitest';
import { get } from 'lodash-es';
import { newFunctionData } from '@/core/chart-builder/chartCatalogue';
import { ChartType } from '@/core/chart-builder/chartType';
import type { FunctionData } from '@/core/chart-builder/FunctionData';
import type { JsonObject } from '@/core/json/json';
import type { TableSchema } from '@/core/schema/SchemaService';
import { formattingsAfterFieldChange, formattingsAfterFunctionChange, formattingsAfterTableChange } from './formattingSync.utils';

const field = (name: string, type = 'double', table = 'orders'): JsonObject => ({ class_name: 'table_field', db_name: 'sample_v2', tbl_name: table, field_name: name, field_type: type });
const zone = { key: 'columns', title: 'Columns' } as Parameters<typeof newFunctionData>[0]['zone'];
const item = (id: number, columnField: JsonObject, change: Partial<FunctionData> = {}): FunctionData => ({
  ...newFunctionData({ id, field: columnField, columnName: String(columnField['field_name']), tableName: String(columnField['tbl_name']), zone }),
  functionFamily: 'Aggregation',
  functionType: 'Sum',
  ...change
});

const revenue = field('revenue');
const cost = field('cost');
const basedOn = (base: JsonObject, summarization = 'sum') => ({ enabled: true, format_type: 'scale', base_on_field: base, summarization });
const optionsWith = (formattings: JsonObject): JsonObject => ({
  class_name: 'table_chart_setting',
  options: { title: { text: 'Sales' }, field_formatting: { revenue: { precision: 3 } }, conditional_formatting: formattings }
});
const formattingAt = (options: JsonObject, path: string): unknown => get(options, `options.conditional_formatting.${path}`);

describe('formattingsAfterFunctionChange', () => {
  const sum = item(1, revenue);
  const average = { ...sum, functionType: 'Average' };
  const change = (options: JsonObject, before: FunctionData[], after: FunctionData[], chartType: string = ChartType.Table) =>
    formattingsAfterFunctionChange(chartType, options, { columns: before }, { columns: after });

  it('moves every formatting on the own field from the previous function to the new one', () => {
    const own = basedOn(revenue);
    const options = change(optionsWith({ revenue: { label: 'revenue', background_color: own, color: own, icon: own, data_bar: { enabled: true } } }), [sum], [average]);
    expect(formattingAt(options, 'revenue')).toEqual({
      label: 'revenue',
      background_color: { ...own, summarization: 'avg' },
      color: { ...own, summarization: 'avg' },
      icon: { ...own, summarization: 'avg' },
      data_bar: { enabled: true }
    });
  });

  it('keeps another function that was picked, another field, and other columns', () => {
    const options = optionsWith({ revenue: { color: basedOn(revenue, 'max'), icon: basedOn(cost) }, cost: { color: basedOn(revenue) } });
    expect(change(options, [sum], [average])).toBe(options);
  });

  it('follows every item that changed, also through listed rows', () => {
    const other = item(2, cost);
    const listed = (value: FunctionData) => ({ ...value, functionFamily: 'None', functionType: '' });
    const options = change(optionsWith({ revenue: { color: basedOn(revenue) }, cost: { color: basedOn(cost) } }), [sum, other], [listed(sum), listed(other)]);
    expect(formattingAt(options, 'revenue.color.summarization')).toBe('select');
    expect(formattingAt(options, 'cost.color.summarization')).toBe('select');
  });

  it('stays with another column of the same name, field and previous function, until that one changes too', () => {
    const options = optionsWith({ revenue: { color: basedOn(revenue) } });
    const second = item(2, revenue);
    const secondAverage = { ...second, functionType: 'Average' };
    expect(change(options, [sum, second], [sum, secondAverage])).toBe(options);
    expect(formattingAt(change(options, [sum, secondAverage], [average, secondAverage]), 'revenue.color.summarization')).toBe('avg');
    expect(formattingAt(change(options, [sum, second], [average, secondAverage]), 'revenue.color.summarization')).toBe('avg');
    for (const other of [{ ...second, name: 'Rev' }, { ...item(2, field('revenue', 'double', 'orders_2024')) }]) {
      expect(formattingAt(change(options, [other, sum], [other, average]), 'revenue.color.summarization')).toBe('avg');
    }
  });

  it('gives the options back when no function changed, or for a chart without formatted columns', () => {
    const options = optionsWith({ revenue: { color: basedOn(revenue) } });
    expect(change(options, [sum], [{ ...sum, sorting: 'Ascending' }])).toBe(options);
    expect(change(options, [sum], [average], ChartType.Pie)).toBe(options);
  });

  it('does not follow the Sorting zone', () => {
    const options = optionsWith({ revenue: { color: basedOn(revenue) } });
    expect(formattingsAfterFunctionChange(ChartType.PivotTable, options, { values: [sum], sorting: [item(3, revenue)] }, { values: [sum], sorting: [item(3, revenue, { functionType: 'Average' })] })).toBe(options);
  });
});

describe('formattingsAfterFieldChange', () => {
  const previous = item(1, revenue);
  const moved = (options: JsonObject, changed: FunctionData, others: FunctionData[] = [], at = { chartType: ChartType.Table as string, zone: 'columns' }, from = previous) =>
    formattingsAfterFieldChange(at.chartType, at.zone, options, { previous: from, changed, before: { [at.zone]: [from, ...others] }, after: { [at.zone]: [changed, ...others] } });

  it('drops the formattings left under a name no column has', () => {
    const options = moved(optionsWith({ revenue: { color: basedOn(revenue) }, region: { color: basedOn(revenue) } }), item(1, cost));
    expect(options).toEqual({ class_name: 'table_chart_setting', options: { title: { text: 'Sales' }, field_formatting: {}, conditional_formatting: { region: { color: basedOn(revenue) } } } });
  });

  it('keeps them while another column has the name', () => {
    const options = optionsWith({ revenue: { color: basedOn(revenue) } });
    expect(moved(options, item(1, cost), [item(2, revenue)])).toBe(options);
  });

  it("moves those on the old field to a field of the same name and its function, and keeps the others", () => {
    const next = field('revenue', 'double', 'orders_2024');
    const options = moved(optionsWith({ revenue: { background_color: basedOn(revenue, 'max'), color: basedOn(cost, 'max') } }), item(1, next, { functionType: 'Average' }));
    expect(formattingAt(options, 'revenue')).toEqual({ background_color: basedOn(next, 'avg'), color: basedOn(cost, 'max') });
    expect(get(options, 'options.field_formatting.revenue')).toEqual({ precision: 3 });
  });

  it('drops those on the old field when the new one is another kind', () => {
    const next = field('revenue', 'string', 'orders_2024');
    const options = moved(optionsWith({ revenue: { background_color: basedOn(revenue), color: basedOn(cost) } }), item(1, next, { functionType: 'Count all' }));
    expect(formattingAt(options, 'revenue')).toEqual({ color: basedOn(cost) });
  });

  it.each(['double', 'string'])('stays while another column of the name is on the old field, the new one being a %s', type => {
    const options = optionsWith({ revenue: { background_color: basedOn(revenue) } });
    const next = item(1, field('revenue', type, 'orders_2024'));
    expect(moved(options, next, [item(2, revenue)])).toBe(options);
    expect(moved(options, next, [item(2, revenue, { name: 'Rev' })])).not.toBe(options);
  });

  it('drops what a rename left under the name the column takes, unless another column had it', () => {
    const renamed = { ...previous, name: 'Rev' };
    const next = item(1, field('revenue', 'double', 'orders_2024'));
    const options = optionsWith({ revenue: { color: basedOn(revenue) }, cost: { color: basedOn(cost) } });
    const dropped = moved(options, next, [], undefined, renamed);
    expect(get(dropped, 'options.conditional_formatting')).toEqual({ cost: { color: basedOn(cost) } });
    expect(get(dropped, 'options.field_formatting')).toEqual({});
    expect(moved(options, next, [item(2, revenue)], undefined, renamed)).toBe(options);
  });

  it('changes nothing for the same field, another zone or another chart', () => {
    const options = optionsWith({ revenue: { color: basedOn(revenue, 'max') } });
    expect(moved(options, item(1, revenue))).toBe(options);
    expect(moved(options, item(1, cost), [], { chartType: ChartType.PivotTable, zone: 'sorting' })).toBe(options);
    expect(moved(options, item(1, cost), [], { chartType: ChartType.Column, zone: 'y_axis' })).toBe(options);
  });
});

describe('formattingsAfterTableChange', () => {
  const table = { dbName: 'sample_v2', name: 'orders' };
  const schema: TableSchema = { dbName: 'sample_v2', name: 'orders', columns: [{ name: 'revenue', displayName: 'Revenue', type: 'double' }] };
  const options = optionsWith({ revenue: { background_color: basedOn(revenue), color: basedOn(cost) }, region: { icon: basedOn(cost, 'max'), data_bar: { enabled: true } } });

  it('switches off the formattings whose base field is gone, keeping the field', () => {
    const result = formattingsAfterTableChange(options, table, schema);
    expect(result.switchedOff).toEqual(['revenue', 'region']);
    expect(formattingAt(result.options, 'revenue')).toEqual({ background_color: basedOn(revenue), color: { ...basedOn(cost), enabled: false } });
    expect(formattingAt(result.options, 'region')).toEqual({ icon: { ...basedOn(cost, 'max'), enabled: false }, data_bar: { enabled: true } });
  });

  it('switches off all on a dropped table', () => {
    expect(formattingsAfterTableChange(options, table, undefined).switchedOff).toEqual(['revenue', 'revenue', 'region']);
  });

  it('gives the options back when every base field is there, is of another table, or its formatting is off', () => {
    const present = optionsWith({ revenue: { color: basedOn(revenue) }, cost: { color: { ...basedOn(cost), enabled: false } }, region: { color: basedOn(field('gone', 'double', 'sales')) } });
    expect(formattingsAfterTableChange(present, table, schema)).toEqual({ options: present, switchedOff: [] });
    expect(formattingsAfterTableChange(present, table, schema).options).toBe(present);
    const plain = { class_name: 'pie', options: {} };
    expect(formattingsAfterTableChange(plain, table, undefined).options).toBe(plain);
  });

  it('does not change the options it is given', () => {
    const before = structuredClone(options);
    formattingsAfterTableChange(options, table, undefined);
    expect(options).toEqual(before);
  });
});
