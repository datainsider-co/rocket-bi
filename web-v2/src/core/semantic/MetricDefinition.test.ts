import { describe, expect, it } from 'vitest';
import { definitionOf, definitionToJson, measureExprOf, measureExprToJson } from './MetricDefinition';

const AMOUNT = { class_name: 'column', column: 'amount' };
const DISCOUNT = { class_name: 'column', column: 'discount' };
/** (amount - discount) * 1.5 */
const NESTED = {
  class_name: 'binary',
  op: '*',
  left: { class_name: 'binary', op: '-', left: AMOUNT, right: DISCOUNT },
  right: { class_name: 'number', value: 1.5 }
};
const NOT_CANCELLED = {
  class_name: 'not_equal',
  field: { class_name: 'table_field', db_name: 'sales', tbl_name: 'orders', field_name: 'status', field_type: 'String' },
  value: 'cancelled'
};
const SIMPLE = {
  class_name: 'simple',
  db_name: 'sales',
  tbl_name: 'orders',
  measure: NESTED,
  aggregation: 'SUM',
  filters: [NOT_CANCELLED],
  time_field: 'created_at'
};
const RATIO = { class_name: 'ratio', numerator_id: 3, denominator_id: 4 };

describe('measureExprOf', () => {
  it('reads a nested formula', () => {
    expect(measureExprOf(NESTED)).toEqual({
      kind: 'binary',
      op: '*',
      left: {
        kind: 'binary',
        op: '-',
        left: { kind: 'column', column: 'amount' },
        right: { kind: 'column', column: 'discount' }
      },
      right: { kind: 'number', value: 1.5 }
    });
  });

  it.each([
    null,
    undefined,
    'amount',
    {},
    { class_name: 'function', name: 'abs' },
    { class_name: 'column' },
    { class_name: 'number', value: '1.5' },
    { class_name: 'binary', op: '%', left: AMOUNT, right: DISCOUNT },
    { class_name: 'binary', op: '+', left: AMOUNT },
    { class_name: 'binary', op: '+', left: AMOUNT, right: { class_name: 'function' } }
  ])('does not recognise %j', json => {
    expect(measureExprOf(json)).toBeUndefined();
  });
});

describe('measureExprToJson', () => {
  it.each([AMOUNT, { class_name: 'number', value: 0 }, NESTED])('writes back %j', json => {
    expect(measureExprToJson(measureExprOf(json)!)).toStrictEqual(json);
  });
});

describe('definitionOf', () => {
  it('reads a simple definition', () => {
    expect(definitionOf(SIMPLE)).toEqual({
      kind: 'simple',
      dbName: 'sales',
      tblName: 'orders',
      measure: measureExprOf(NESTED),
      aggregation: 'SUM',
      filters: [NOT_CANCELLED],
      timeField: 'created_at'
    });
  });

  it('reads a ratio', () => {
    expect(definitionOf(RATIO)).toEqual({ kind: 'ratio', numeratorId: 3, denominatorId: 4 });
  });

  it.each([null, undefined])('reads a time field of %j as none', timeField => {
    expect(definitionOf({ ...SIMPLE, time_field: timeField })).toMatchObject({ kind: 'simple', timeField: undefined });
  });

  it('reads missing filters as none', () => {
    expect(definitionOf({ ...SIMPLE, filters: undefined })).toMatchObject({ filters: [] });
  });

  it.each([
    null,
    undefined,
    'simple',
    {},
    { class_name: 'cumulative' },
    { ...SIMPLE, db_name: undefined },
    { ...SIMPLE, tbl_name: 1 },
    { ...SIMPLE, measure: { class_name: 'function' } },
    { ...SIMPLE, aggregation: 'MEDIAN' },
    { ...SIMPLE, filters: ['status = 1'] },
    { ...SIMPLE, filters: NOT_CANCELLED },
    { ...RATIO, numerator_id: undefined },
    { ...RATIO, denominator_id: '4' }
  ])('does not recognise %j', json => {
    expect(definitionOf(json)).toBeUndefined();
  });
});

describe('definitionToJson', () => {
  it.each([SIMPLE, RATIO])('writes back %j', json => {
    expect(definitionToJson(definitionOf(json)!)).toStrictEqual(json);
  });

  it('keeps filters exactly as the server sent them', () => {
    const filters = [NOT_CANCELLED, { class_name: 'or', conditions: [{ class_name: 'in', possible_values: ['a_b', 'aB'], oddKey: null }] }];

    expect(definitionToJson(definitionOf({ ...SIMPLE, filters })!)['filters']).toStrictEqual(filters);
  });

  it('leaves out a missing time field', () => {
    const { time_field: _timeField, ...withoutTime } = SIMPLE;

    expect(definitionToJson(definitionOf(withoutTime)!)).toStrictEqual(withoutTime);
  });
});
