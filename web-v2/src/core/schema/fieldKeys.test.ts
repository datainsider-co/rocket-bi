import { describe, expect, it } from 'vitest';
import { databaseOf, fieldKeyOf, isSameField, tableKeyOf, tableNameOf } from './fieldKeys';

const stored = { class_name: 'table_field', db_name: 'sample_v2', tbl_name: 'sales', field_name: 'region', field_type: 'string' };
const read = { className: 'table_field', dbName: 'sample_v2', tblName: 'sales', fieldName: 'region', fieldType: 'string' };
const viewField = (view: string) => ({ class_name: 'view_field', view_name: view, field_name: 'region', field_type: 'string' });

describe('fieldKeyOf', () => {
  it('names a column by its table, however its keys are written', () => {
    expect(fieldKeyOf(stored)).toBe('sample_v2.sales.region');
    expect(fieldKeyOf(read)).toBe('sample_v2.sales.region');
    expect(fieldKeyOf(viewField('tbl_1'))).toBe('tbl_1.region');
  });

  it.each([undefined, null, 'region', {}, { db_name: 'sample_v2', tbl_name: 'sales' }])('is empty for %j, which names no column', field => {
    expect(fieldKeyOf(field)).toBe('');
  });
});

describe('tableKeyOf', () => {
  it('names the table or the ad hoc view of a column', () => {
    expect(tableKeyOf(stored)).toBe('sample_v2.sales');
    expect(tableKeyOf(viewField('tbl_1'))).toBe('tbl_1');
    expect(tableKeyOf(undefined)).toBe('');
  });
});

describe('databaseOf, tableNameOf', () => {
  it('reads the parts of a table column, and of an ad hoc one, which has no database', () => {
    expect([databaseOf(read), tableNameOf(read)]).toEqual(['sample_v2', 'sales']);
    expect([databaseOf(viewField('tbl_1')), tableNameOf(viewField('tbl_1'))]).toEqual(['', 'tbl_1']);
  });
});

describe('isSameField', () => {
  it('compares the table and the name', () => {
    expect(isSameField(stored, read)).toBe(true);
    expect(isSameField(stored, { ...read, tblName: 'orders' })).toBe(false);
    expect(isSameField(viewField('tbl_1'), viewField('tbl_2'))).toBe(false);
  });

  it('takes no two missing fields for the same one', () => {
    expect(isSameField(undefined, undefined)).toBe(false);
    expect(isSameField({}, {})).toBe(false);
  });
});
