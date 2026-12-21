import { describe, expect, it } from 'vitest';
import type { TableSchema } from '@/core/schema/SchemaService';
import { plainTableOf, tableOptions, timeFieldOptions, timeFieldProblem } from './baseTable.utils';

const TABLE: TableSchema = {
  dbName: 'sales',
  name: 'orders',
  displayName: 'Orders',
  columns: [
    { name: 'amount', displayName: 'Amount', type: 'double' },
    { name: 'created_at', displayName: 'Created at', type: 'datetime' },
    { name: 'day', displayName: 'Day', type: 'Date' },
    { name: 'ngày bán', displayName: 'Ngày bán', type: 'date' },
    { name: 'items', displayName: 'Items', type: 'nested', nestedColumns: [{ name: 'sku', displayName: 'SKU', type: 'string' }] }
  ],
  expressionColumns: [{ name: 'total', displayName: 'Total', type: 'double' }],
  calculatedColumns: [{ name: 'net', displayName: 'Net', type: 'double' }]
};
const PLAIN = plainTableOf(TABLE);

describe('plainTableOf', () => {
  it('keeps only the columns a metric may use', () => {
    expect(PLAIN.columns.map(column => column.name)).toEqual(['amount', 'created_at', 'day']);
    expect(PLAIN).not.toHaveProperty('expressionColumns');
    expect(PLAIN).not.toHaveProperty('calculatedColumns');
  });

  it('does not change its input', () => {
    expect(TABLE.columns).toHaveLength(5);
  });
});

describe('tableOptions', () => {
  it('lists tables by display name, else by name', () => {
    expect(tableOptions([{ ...TABLE, name: 'zeta', displayName: undefined }, TABLE])).toEqual([
      { value: 'orders', label: 'Orders' },
      { value: 'zeta', label: 'zeta' }
    ]);
    expect(tableOptions(undefined)).toEqual([]);
  });
});

describe('timeFieldOptions', () => {
  it('lists the date columns only', () => {
    expect(timeFieldOptions(PLAIN, '')).toEqual([
      { value: 'created_at', label: 'Created at' },
      { value: 'day', label: 'Day' }
    ]);
  });

  it('keeps showing a time field the table lost', () => {
    expect(timeFieldOptions(PLAIN, 'paid_at').at(-1)).toEqual({ value: 'paid_at', label: 'paid_at' });
    expect(timeFieldOptions(undefined, 'paid_at')).toEqual([{ value: 'paid_at', label: 'paid_at' }]);
  });
});

describe('timeFieldProblem', () => {
  it.each(['paid_at', 'amount'])('flags %s, not a date column of the table', name => {
    expect(timeFieldProblem(PLAIN, name)).toMatch(name);
  });

  it('is quiet for a date column, no time field or a table not loaded', () => {
    expect(timeFieldProblem(PLAIN, 'day')).toBeUndefined();
    expect(timeFieldProblem(PLAIN, '')).toBeUndefined();
    expect(timeFieldProblem(undefined, 'paid_at')).toBeUndefined();
  });
});
