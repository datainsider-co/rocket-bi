import { describe, expect, it } from 'vitest';
import { toCondition, type ToolFilter } from './conditions.ts';

const on = (f: Omit<ToolFilter, 'table' | 'column'>): ToolFilter => ({ table: 'sales.customers', column: 'region', ...f });
const field = { class_name: 'table_field', db_name: 'sales', tbl_name: 'customers', field_name: 'region', field_type: 'String' };

describe('toCondition', () => {
  it.each([
    ['eq', 'equal'],
    ['neq', 'not_equal'],
    ['gt', 'greater_than'],
    ['gte', 'greater_than_or_equal'],
    ['lt', 'less_than'],
    ['lte', 'less_than_or_equal']
  ] as const)('%s compares with one value', (op, className) => {
    expect(toCondition(on({ op, value: 'north' }), 'String')).toEqual({ class_name: className, field, value: 'north' });
  });

  it('in and not_in take possible values', () => {
    expect(toCondition(on({ op: 'in', values: ['north', 'south'] }), 'String')).toEqual({ class_name: 'in', field, possible_values: ['north', 'south'] });
    expect(toCondition(on({ op: 'not_in', values: ['east'] }), 'String')).toMatchObject({ class_name: 'not_in', possible_values: ['east'] });
  });

  it('between takes min and max', () => {
    expect(toCondition(on({ op: 'between', values: ['a', 'm'] }), 'String')).toEqual({ class_name: 'between', field, min: 'a', max: 'm' });
  });

  it('null checks need no value', () => {
    expect(toCondition(on({ op: 'is_null' }), 'String')).toEqual({ class_name: 'null', field });
    expect(toCondition(on({ op: 'not_null' }), 'String')).toEqual({ class_name: 'not_null', field });
  });

  it('the field carries the column type', () => {
    expect(toCondition({ table: 'sales.orders', column: 'amount', op: 'gt', value: '10' }, 'Float64')).toMatchObject({
      field: { db_name: 'sales', tbl_name: 'orders', field_name: 'amount', field_type: 'Float64' }
    });
  });

  it('a missing value names the column and the op', () => {
    expect(() => toCondition(on({ op: 'in' }), 'String')).toThrow(/sales\.customers\.region.*'in'/);
    expect(() => toCondition(on({ op: 'eq' }), 'String')).toThrow(/region/);
    expect(() => toCondition(on({ op: 'between', values: ['a'] }), 'String')).toThrow(/between/);
  });
});
