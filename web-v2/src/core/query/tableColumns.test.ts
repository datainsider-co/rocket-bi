import { describe, expect, it } from 'vitest';
import { isGroupedQuery, returnedColumnsOf, withFormatterColumns } from './tableColumns';

const field = (name: string) => ({ class_name: 'table_field', db_name: 'sample_v2', tbl_name: 'sales', field_name: name });
const column = (name: string, className: string) => ({ name, function: { class_name: className, field: field(name) } });
const formatter = (key: string, name: string, className: string) => ({ ...column(name, className), name: `hidden_${name}`, formatter_key: key });

const region = column('region', 'group');
const country = column('country', 'select');
const revenue = column('total_revenue', 'sum');

describe('isGroupedQuery', () => {
  it('counts group by columns and aggregates', () => {
    expect(isGroupedQuery([country, region])).toBe(true);
    expect(isGroupedQuery([revenue])).toBe(true);
  });

  it('is off for columns that list rows', () => {
    expect(isGroupedQuery([country, column('region', 'select_distinct')])).toBe(false);
    expect(isGroupedQuery([])).toBe(false);
  });
});

describe('returnedColumnsOf', () => {
  it('puts the group by columns first, then the aggregates, without the others', () => {
    expect(returnedColumnsOf([country, revenue, region])).toEqual([region, revenue]);
  });

  it('keeps the columns as they are without a group by', () => {
    expect(returnedColumnsOf([revenue, country])).toEqual([revenue, country]);
  });
});

describe('withFormatterColumns', () => {
  const flat = (columns: unknown[], formatters: unknown[]) => ({ class_name: 'table_chart_setting', columns, formatters });
  const byProfit = (className: string) => formatter('totalRevenue_background', 'total_profit', className);

  it('puts the formatters after the columns, and leaves the setting as it was', () => {
    const setting = flat([region, revenue], [byProfit('sum')]);
    const snapshot = structuredClone(setting);
    expect(withFormatterColumns(setting)).toEqual({ ...setting, columns: [region, revenue, byProfit('sum')] });
    expect(setting).toEqual(snapshot);
  });

  it.each(['select', 'select_distinct', 'group'])('sends no %s formatter with a grouped table', className => {
    const result = withFormatterColumns(flat([region, revenue], [byProfit(className), formatter('totalRevenue_color', 'units_sold', 'sum')]));
    expect(result.columns).toEqual([region, revenue, formatter('totalRevenue_color', 'units_sold', 'sum')]);
  });

  it('sends only select formatters with a table that lists rows', () => {
    const listed = [country, column('total_revenue', 'select')];
    const counted = flat(listed, [byProfit('count')]);
    expect(withFormatterColumns(counted)).toBe(counted);
    expect(withFormatterColumns(flat(listed, [byProfit('count'), byProfit('select')])).columns).toEqual([...listed, byProfit('select')]);
  });

  it('leaves out the columns the server would drop, whose places would shift the formatter keys', () => {
    expect(withFormatterColumns(flat([country, region, revenue], [byProfit('sum')])).columns).toEqual([region, revenue, byProfit('sum')]);
  });

  it("leaves out a formatter that repeats its own column, as v1 saved them: the cell is its value", () => {
    const repeated = flat([region, revenue], [formatter('totalRevenue_background', 'total_revenue', 'sum')]);
    expect(withFormatterColumns(repeated)).toBe(repeated);
  });

  it('leaves out what v1 let one pick but the server fails on, which would take the chart down', () => {
    const measure = { class_name: 'expression_field', db_name: 'sample_v2', tbl_name: 'sales', field_name: 'margin' };
    const on = (className: string, formatterField: object) => ({ ...byProfit(className), function: { class_name: className, field: formatterField } });
    const sent = (formatters: unknown[]) => withFormatterColumns(flat([region, revenue], formatters)).columns;
    expect(sent([on('sum', measure)])).toEqual([region, revenue]);
    expect(sent([on('select_expression', field('total_profit'))])).toEqual([region, revenue]);
    expect(sent([on('select_expression', measure)])).toHaveLength(3);
    expect(sent([on('sum', { ...field('budget'), tbl_name: 'targets' })])).toEqual([region, revenue]);
    const listed = flat([country], [on('select', measure)]);
    expect(withFormatterColumns(listed)).toBe(listed);
  });

  it('leaves the other settings alone, whose formatters the server queries itself', () => {
    const collapse = { ...flat([region, revenue], [byProfit('sum')]), class_name: 'group_table_chart_setting' };
    expect(withFormatterColumns(collapse)).toBe(collapse);
    const bare = { class_name: 'table_chart_setting' };
    expect(withFormatterColumns(bare)).toBe(bare);
  });
});
