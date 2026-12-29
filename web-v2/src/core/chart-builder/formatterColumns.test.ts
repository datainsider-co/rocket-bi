import { describe, expect, it } from 'vitest';
import type { JsonObject } from '@/core/json/json';
import { formatterColumnsOf, readsOwnCell, summarizationOf, summarizationsOf, tableFormattersOf, withOptions } from './formatterColumns';

const field = (name: string, type = 'double', className = 'table_field'): JsonObject => ({ class_name: className, db_name: 'sample_v2', tbl_name: 'sales', field_name: name, field_type: type });
const profit = field('total_profit');
const region = field('region', 'string');
const margin = field('margin', 'double', 'expression_field');
const column = (name: string, className: string, columnField = field(name)): JsonObject => ({ name, function: { class_name: className, field: columnField } });
const revenue = column('total_revenue', 'sum');

const config = (baseOnField: JsonObject, others: JsonObject = {}): JsonObject => ({ enabled: true, format_type: 'scale', base_on_field: baseOnField, summarization: 'sum', ...others });
/** Stored options (`setting.options`) with one column's formatting. */
const optionsWith = (formatting: JsonObject, key = 'total_revenue') => ({ class_name: 'table_chart_setting', options: { conditional_formatting: { [key]: { label: key, ...formatting } } } });

describe('formatterColumnsOf', () => {
  it("queries the field another column is colored by, in the server's keys", () => {
    expect(formatterColumnsOf(optionsWith({ background_color: config(profit) }), [revenue], true)).toEqual([
      {
        name: '__formatter_0__',
        function: { class_name: 'sum', field: profit },
        is_horizontal_view: false,
        is_collapse: false,
        is_calc_group_total: true,
        is_calc_min_max: true,
        formatter_key: 'totalRevenue_background'
      }
    ]);
  });

  it('numbers the formatters of every column and formatting', () => {
    const options = optionsWith({ icon: config(profit), color: config(profit), background_color: config(profit), data_bar: { enabled: true } });
    const formatters = formatterColumnsOf(options, [revenue], true);
    expect(formatters.map(item => [item['name'], item['formatter_key']])).toEqual([
      ['__formatter_0__', 'totalRevenue_background'],
      ['__formatter_1__', 'totalRevenue_color'],
      ['__formatter_2__', 'totalRevenue_icon']
    ]);
  });

  it('needs no column for the own field by the own function, only by another one', () => {
    const own = optionsWith({ background_color: config(field('total_revenue')) });
    expect(formatterColumnsOf(own, [revenue], true)).toEqual([]);
    expect(formatterColumnsOf(own, [column('total_revenue', 'avg')], true)).toMatchObject([{ function: { class_name: 'sum' } }]);
  });

  it.each([
    ['string', 'count', 'count'],
    ['string', 'count_distinct', 'count_distinct'],
    ['string', 'group', 'count'],
    ['datetime', 'count', 'count'],
    ['bool', 'count', 'count']
  ])('sums up the own %s field of a group by column (%s), which has no number of its own', (type, summarization, className) => {
    const own = field('region', type);
    const formatters = formatterColumnsOf(optionsWith({ color: config(own, { summarization }) }, 'region'), [column('region', 'group', own)], true);
    expect(formatters).toMatchObject([{ function: { class_name: className, field: own }, is_calc_min_max: true, formatter_key: 'region_color' }]);
  });

  it('needs none for the own field of a group by column that is a number, or by field value', () => {
    const units = field('units_sold', 'int32');
    expect(formatterColumnsOf(optionsWith({ color: config(units, { summarization: 'count' }) }, 'units_sold'), [column('units_sold', 'group', units)], true)).toEqual([]);
    const byValue = config(region, { format_type: 'fieldValue', summarization: 'first' });
    expect(formatterColumnsOf(optionsWith({ color: byValue }, 'region'), [column('region', 'group', region)], true)).toEqual([]);
  });

  it('needs none for the own field of a listed column, though v1 saved a count', () => {
    const counted = optionsWith({ color: config(region, { summarization: 'count' }) }, 'region');
    expect(formatterColumnsOf(counted, [column('region', 'select', region)], false)).toEqual([]);
    expect(formatterColumnsOf(counted, [column('region', 'select_distinct', region)], false)).toEqual([]);
  });

  it('has no range for first and last, nor for a text column', () => {
    const byValue = config(region, { format_type: 'fieldValue', summarization: 'last' });
    expect(formatterColumnsOf(optionsWith({ color: byValue }), [revenue], true)).toMatchObject([{ function: { class_name: 'last' }, is_calc_min_max: false, is_calc_group_total: false }]);
    const listed = formatterColumnsOf(optionsWith({ color: byValue }), [column('total_revenue', 'select')], false);
    expect(listed).toMatchObject([{ function: { class_name: 'select' }, is_calc_min_max: false }]);
  });

  it('never selects in a grouped query', () => {
    const summarized = (base: JsonObject, others: JsonObject = {}) =>
      formatterColumnsOf(optionsWith({ color: config(base, { summarization: 'select', ...others }) }), [revenue], true).map(item => (item['function'] as JsonObject)['class_name']);
    expect(summarized(profit)).toEqual(['sum']);
    expect(summarized(region)).toEqual(['count']);
    expect(summarized(field('created', 'datetime'))).toEqual(['count']);
    expect(summarized(region, { format_type: 'fieldValue' })).toEqual(['first']);
  });

  it('always selects in a query that lists rows, whatever v1 saved', () => {
    const counted = optionsWith({ color: config(region, { summarization: 'count' }) });
    expect(formatterColumnsOf(counted, [column('total_revenue', 'select')], false)).toMatchObject([{ function: { class_name: 'select', field: region } }]);
  });

  it('skips what is off, has no field, or formats a column that left the chart', () => {
    expect(formatterColumnsOf(optionsWith({ color: config(profit, { enabled: false }) }), [revenue], true)).toEqual([]);
    expect(formatterColumnsOf(optionsWith({ color: { enabled: true, summarization: 'sum' } }), [revenue], true)).toEqual([]);
    expect(formatterColumnsOf(optionsWith({ color: config(profit) }, 'units_sold'), [revenue], true)).toEqual([]);
    expect(formatterColumnsOf({}, [revenue], true)).toEqual([]);
  });

  it('skips a measure where nothing can read it', () => {
    expect(formatterColumnsOf(optionsWith({ color: config(margin) }), [column('total_revenue', 'select')], false)).toEqual([]);
    expect(formatterColumnsOf(optionsWith({ color: config(margin) }), [revenue], true)).toMatchObject([{ function: { class_name: 'select_expression', field: margin } }]);
  });

  it('queries a formatting once for two columns of the same name', () => {
    expect(formatterColumnsOf(optionsWith({ color: config(profit) }), [revenue, revenue], true)).toHaveLength(1);
  });
});

describe('summarizationsOf', () => {
  it('gives the functions of the field, the default one first', () => {
    expect(summarizationsOf('scale', profit, true)).toEqual(['sum', 'avg', 'min', 'max', 'count', 'count_distinct']);
    expect(summarizationsOf('rules', region, true)).toEqual(['count', 'count_distinct']);
    expect(summarizationsOf('fieldValue', region, true)).toEqual(['first', 'last']);
  });

  it('leaves a measure to its own expression', () => {
    expect(summarizationsOf('scale', margin, true)).toEqual(['select_expression']);
    expect(summarizationsOf('scale', margin, false)).toEqual([]);
    expect(summarizationsOf('fieldValue', margin, true)).toEqual([]);
  });

  it('counts what is neither a number nor a text', () => {
    expect(summarizationsOf('scale', field('active', 'bool'), true)).toEqual(['count', 'count_distinct']);
  });

  it('only selects without a grouping', () => {
    expect(summarizationsOf('fieldValue', region, false)).toEqual(['select']);
  });
});

describe('summarizationOf', () => {
  const avg = { class_name: 'avg', field: field('total_revenue') };

  it('keeps the stored one while the query can run it', () => {
    expect(summarizationOf({ formatType: 'scale', baseOnField: profit, summarization: 'max' }, true)).toBe('max');
    expect(summarizationOf({ formatType: 'scale', baseOnField: profit, summarization: 'max' }, false)).toBe('select');
  });

  it("falls back to the column's function on its own field, else to the default", () => {
    const stale = (base: JsonObject) => ({ formatType: 'scale', baseOnField: base, summarization: 'select' });
    expect(summarizationOf(stale(field('total_revenue')), true, avg)).toBe('avg');
    expect(summarizationOf(stale(profit), true, avg)).toBe('sum');
  });
});

describe('readsOwnCell', () => {
  const own = (others: JsonObject) => ({ formatType: 'scale', baseOnField: field('total_revenue'), summarization: 'sum', ...others });

  it('compares the function on the own field', () => {
    expect(readsOwnCell(own({}), revenue['function'])).toBe(true);
    expect(readsOwnCell(own({ summarization: 'avg' }), revenue['function'])).toBe(false);
    expect(readsOwnCell(own({ baseOnField: profit }), revenue['function'])).toBe(false);
  });

  it.each(['group', 'select', 'select_distinct'])('takes the cell of a number in a %s column as the field itself', className => {
    expect(readsOwnCell(own({ summarization: 'count' }), { class_name: className, field: field('total_revenue') })).toBe(true);
  });

  it('takes the text of a group by column for a field value only, that of a listed column always', () => {
    const byRegion = (formatType: string) => ({ formatType, baseOnField: region, summarization: 'group' });
    expect(readsOwnCell(byRegion('scale'), { class_name: 'group', field: region })).toBe(false);
    expect(readsOwnCell(byRegion('rules'), { class_name: 'group', field: region })).toBe(false);
    expect(readsOwnCell(byRegion('fieldValue'), { class_name: 'group', field: region })).toBe(true);
    expect(readsOwnCell(byRegion('scale'), { class_name: 'select', field: region })).toBe(true);
    expect(readsOwnCell(byRegion('scale'), { class_name: 'select_distinct', field: region })).toBe(true);
  });

  it('does not take a count for the text a field value needs', () => {
    expect(readsOwnCell({ formatType: 'fieldValue', baseOnField: region, summarization: 'count' }, { class_name: 'count', field: region })).toBe(false);
  });
});

describe('tableFormattersOf', () => {
  const options = optionsWith({ color: config(profit) });

  it('groups a pivot table always, a flatten or collapse table by its columns', () => {
    const functions = (setting: JsonObject) => tableFormattersOf(setting)?.map(item => (item['function'] as JsonObject)['class_name']);
    const listed = [column('total_revenue', 'select')];
    expect(functions({ class_name: 'pivot_table_chart_setting', rows: [], columns: [], values: [revenue], options })).toEqual(['sum']);
    expect(functions({ class_name: 'table_chart_setting', columns: [revenue], options })).toEqual(['sum']);
    expect(functions({ class_name: 'table_chart_setting', columns: listed, options })).toEqual(['select']);
    expect(functions({ class_name: 'group_table_chart_setting', columns: listed, options })).toEqual(['select']);
  });

  it("formats a pivot table's rows only without columns across, where they show no formatter", () => {
    const rows = [column('region', 'group', region)];
    const setting = { class_name: 'pivot_table_chart_setting', rows, columns: [], values: [], options: optionsWith({ color: config(profit) }, 'region') };
    expect(tableFormattersOf(setting)).toHaveLength(1);
    expect(tableFormattersOf({ ...setting, columns: [column('channel', 'group')] })).toEqual([]);
  });

  it('has none for a column the server drops, nor for other charts', () => {
    const dropped = column('total_revenue', 'select');
    expect(tableFormattersOf({ class_name: 'table_chart_setting', columns: [column('region', 'group', region), dropped], options })).toEqual([]);
    expect(tableFormattersOf({ class_name: 'pie_chart_setting', options })).toBeUndefined();
  });
});

describe('withOptions', () => {
  const v1Formatters = [{ name: 'totalRevenueBackground', formatter_key: 'totalRevenue_background' }];
  const options = optionsWith({ color: config(profit) });
  const setting = { class_name: 'table_chart_setting', columns: [revenue], filters: ['f'], formatters: v1Formatters, options };

  it('keeps the stored formatters while the conditional formatting is the same', () => {
    const titled = { ...options, options: { ...options.options, title: { text: 'Sales' } } };
    expect(withOptions(setting, titled)).toEqual({ ...setting, options: titled });
  });

  it('builds them again, and nothing else, once the formatting changed', () => {
    const byMax = optionsWith({ color: config(profit, { summarization: 'max' }) });
    expect(withOptions(setting, byMax)).toEqual({ ...setting, options: byMax, formatters: formatterColumnsOf(byMax, [revenue], true) });
  });

  it('gives a chart that is no table its options only', () => {
    const pie = { class_name: 'pie_chart_setting', options: {} };
    expect(withOptions(pie, options)).toEqual({ ...pie, options });
  });
});
