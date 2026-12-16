import { describe, expect, it } from 'vitest';
import type { JsonObject } from '@/core/json/json';
import type { MeasureExpr } from '@/core/semantic/MetricDefinition';
import { aMetricDetail, definitionJson } from '../testing';
import { formValuesOf } from './metricForm.utils';
import { definitionChanged, draftDefinition, isSaveLocked, previewInputOf, saveErrorField, saveOf } from './metricFormSave.utils';
import { aForm } from './testing';

const column = (name: string): MeasureExpr => ({ kind: 'column', column: name });
const AMOUNT = column('amount');
const NET: MeasureExpr = { kind: 'binary', op: '-', left: AMOUNT, right: column('discount') };
const status = { class_name: 'table_field', db_name: 'sales', tbl_name: 'orders', field_name: 'status', field_type: 'string' };
const PAID: JsonObject = { class_name: 'equal', field: status, value: 'paid' };
const REVENUE = aMetricDetail();
const RATIO = aMetricDetail({ definition: { class_name: 'ratio', numerator_id: 3, denominator_id: 4 } });

describe('draftDefinition', () => {
  it('is a simple definition once its formula is read', () => {
    expect(draftDefinition(aForm({ formula: 'amount - discount', filters: [PAID] }), NET)).toEqual({
      kind: 'simple',
      dbName: 'sales',
      tblName: 'orders',
      measure: NET,
      aggregation: 'SUM',
      filters: [PAID],
      timeField: 'created_at'
    });
  });

  it('has no time field when none is picked', () => {
    expect(draftDefinition(aForm({ timeField: '' }), AMOUNT)).toMatchObject({ timeField: undefined });
  });

  it('is a ratio once both parts are picked, without any formula', () => {
    expect(draftDefinition(aForm({ type: 'ratio', numeratorId: 3, denominatorId: 4 }))).toEqual({ kind: 'ratio', numeratorId: 3, denominatorId: 4 });
  });

  it('is undefined until it is complete', () => {
    expect(draftDefinition(aForm())).toBeUndefined();
    expect(draftDefinition(aForm({ tblName: '' }), AMOUNT)).toBeUndefined();
    expect(draftDefinition(aForm({ type: 'ratio', numeratorId: 3 }), AMOUNT)).toBeUndefined();
  });
});

describe('definitionChanged', () => {
  const changed = (changes: Parameters<typeof aForm>[0], measure?: MeasureExpr, detail = REVENUE) => definitionChanged(aForm(changes), measure, detail);

  it('is false for an untouched form, before and after its formula is checked', () => {
    expect(changed({})).toBe(false);
    expect(changed({}, AMOUNT)).toBe(false);
  });

  it('is false for a formula written another way, once it is read', () => {
    expect(changed({ formula: '( amount )' })).toBe(true);
    expect(changed({ formula: '( amount )' }, AMOUNT)).toBe(false);
  });

  it('is false for a negative number, which the formula writes as 0 - 5', () => {
    const detail = aMetricDetail({ definition: definitionJson({ measure: { class_name: 'number', value: -5 } }) });
    const read: MeasureExpr = { kind: 'binary', op: '-', left: { kind: 'number', value: 0 }, right: { kind: 'number', value: 5 } };

    expect(formValuesOf(detail).formula).toBe('0 - 5');
    expect(definitionChanged(formValuesOf(detail), read, detail)).toBe(false);
  });

  it('is false for filters that only went through the editor', () => {
    const detail = aMetricDetail({ definition: definitionJson({ filters: [PAID] }) });

    expect(definitionChanged(aForm({ filters: [{ class_name: 'and', conditions: [PAID] }] }), AMOUNT, detail)).toBe(false);
  });

  it.each([
    { tblName: 'returns' },
    { dbName: 'other' },
    { aggregation: 'AVG' as const },
    { timeField: '' },
    { filters: [PAID] },
    { type: 'ratio' as const, numeratorId: 3, denominatorId: 4 }
  ])('is true after %j', change => {
    expect(changed(change, AMOUNT)).toBe(true);
  });

  it('is true for another formula', () => {
    expect(changed({ formula: 'amount - discount' }, NET)).toBe(true);
  });

  it('compares the parts of a ratio', () => {
    expect(definitionChanged(formValuesOf(RATIO), undefined, RATIO)).toBe(false);
    expect(definitionChanged({ ...formValuesOf(RATIO), denominatorId: 5 }, undefined, RATIO)).toBe(true);
  });

  it('compares with the pending version, not the running one', () => {
    const detail = aMetricDetail({ pending_version_id: 12, pending_definition: definitionJson({ aggregation: 'AVG' }) });

    expect(definitionChanged(formValuesOf(detail), AMOUNT, detail)).toBe(false);
    expect(definitionChanged({ ...formValuesOf(detail), aggregation: 'SUM' }, AMOUNT, detail)).toBe(true);
  });

  it('is false when the definition cannot be read: the form shows none of it', () => {
    const detail = aMetricDetail({ definition: { class_name: 'cumulative' } });

    expect(definitionChanged(formValuesOf(detail), undefined, detail)).toBe(false);
  });
});

describe('isSaveLocked', () => {
  const CHECKING = { checking: true };
  const REFUSED = { checking: false, error: "column 'cost' not found" };
  const READ = { checking: false, measure: AMOUNT };

  it('waits for the formula of a new metric', () => {
    expect(isSaveLocked(aForm(), CHECKING)).toBe(true);
    expect(isSaveLocked(aForm(), REFUSED)).toBe(true);
    expect(isSaveLocked(aForm(), READ)).toBe(false);
  });

  it('leaves an empty formula to the rules of the form', () => {
    expect(isSaveLocked(aForm({ formula: '' }), { checking: false })).toBe(false);
  });

  it('does not wait when the definition did not change', () => {
    expect(isSaveLocked(aForm({ description: 'x' }), CHECKING, REVENUE)).toBe(false);
    expect(isSaveLocked(aForm({ description: 'x' }), REFUSED, REVENUE)).toBe(false);
  });

  it('waits when it did', () => {
    expect(isSaveLocked(aForm({ formula: 'cost' }), REFUSED, REVENUE)).toBe(true);
    expect(isSaveLocked(aForm({ aggregation: 'AVG' }), CHECKING, REVENUE)).toBe(true);
  });

  it('does not look at the formula of a ratio', () => {
    expect(isSaveLocked(aForm({ type: 'ratio' }), REFUSED)).toBe(false);
  });
});

describe('previewInputOf', () => {
  it('is the definition once the formula is read', () => {
    expect(previewInputOf(aForm(), { checking: false, measure: AMOUNT })).toEqual({ definition: expect.objectContaining({ measure: AMOUNT }), isChecking: false });
  });

  it('has no definition while the formula is being read, and says so', () => {
    expect(previewInputOf(aForm(), { checking: true })).toEqual({ definition: undefined, isChecking: true });
  });

  it('is not checking a formula the server refused, nor one that is missing', () => {
    expect(previewInputOf(aForm(), { checking: false, error: 'x' })).toEqual({ definition: undefined, isChecking: false });
    expect(previewInputOf(aForm({ formula: '' }), { checking: false })).toEqual({ definition: undefined, isChecking: false });
  });

  it('does not wait for the formula of the other type', () => {
    const ratio = aForm({ type: 'ratio', numeratorId: 3, denominatorId: 4 });

    expect(previewInputOf(ratio, { checking: true })).toEqual({ definition: { kind: 'ratio', numeratorId: 3, denominatorId: 4 }, isChecking: false });
    expect(previewInputOf(aForm({ type: 'ratio' }), { checking: true })).toEqual({ definition: undefined, isChecking: false });
  });
});

describe('saveOf', () => {
  it('creates with everything typed', () => {
    const values = aForm({ displayName: ' Revenue ', description: ' Money in ', synonyms: ['sales', ' '], format: 'number', targets: [] });

    expect(saveOf(values, AMOUNT)).toEqual({
      kind: 'create',
      input: {
        name: 'revenue',
        displayName: 'Revenue',
        description: 'Money in',
        synonyms: ['sales'],
        format: 'number',
        direction: 'up_is_good',
        targets: [],
        definition: expect.objectContaining({ kind: 'simple', measure: AMOUNT })
      }
    });
  });

  it('creates nothing without a definition', () => {
    expect(saveOf(aForm(), undefined)).toBeUndefined();
  });

  it.each([
    [{}, {}],
    [{ description: 'All money in' }, { description: 'All money in' }],
    [{ description: '' }, { description: '' }],
    [{ displayName: 'Sales' }, { displayName: 'Sales' }],
    [{ synonyms: [] }, { synonyms: [] }],
    [{ format: 'number' as const }, { format: 'number' }],
    [{ currencyCode: 'VND' }, { format: 'currency:VND' }],
    [{ direction: 'neutral' as const }, { direction: 'neutral' }],
    [{ targets: [{ grain: 'month', value: 5, validFrom: '', validTo: '' }] }, { targets: [{ grain: 'month', value: 5 }] }]
  ])('updates only what changed: %j', (change, changes) => {
    expect(saveOf(aForm(change), AMOUNT, REVENUE)).toStrictEqual({ kind: 'update', id: 7, changes });
  });

  it('sends no definition when only other fields changed and the formula is not checked', () => {
    expect(saveOf(aForm({ description: 'x' }), undefined, REVENUE)).toStrictEqual({ kind: 'update', id: 7, changes: { description: 'x' } });
  });

  it('sends the whole definition when a part of it changed', () => {
    expect(saveOf(aForm({ aggregation: 'AVG' }), AMOUNT, REVENUE)).toMatchObject({
      changes: { definition: { kind: 'simple', aggregation: 'AVG', measure: AMOUNT, timeField: 'created_at' } }
    });
  });

  it('refuses to save a changed definition whose formula is not read', () => {
    expect(saveOf(aForm({ formula: 'amount - cost' }), undefined, REVENUE)).toBeUndefined();
  });

  it('turns a simple metric into a ratio', () => {
    expect(saveOf(aForm({ type: 'ratio', numeratorId: 3, denominatorId: 4 }), AMOUNT, REVENUE)).toStrictEqual({
      kind: 'update',
      id: 7,
      changes: { definition: { kind: 'ratio', numeratorId: 3, denominatorId: 4 } }
    });
  });
});

describe('saveErrorField', () => {
  it.each([
    ["metric 'revenue' already exists", 'simple', true, 'name'],
    ["invalid metric name 'X': must match ^[a-z]", 'simple', true, 'name'],
    ['numerator metric 3 not found', 'ratio', true, 'numeratorId'],
    ['denominator metric 4 must be a simple metric', 'ratio', false, 'denominatorId'],
    ["unsupported measure column name 'đơn': must match x", 'simple', false, 'formula'],
    ["unsupported time field name 'a b': must match x", 'simple', false, 'timeField'],
    ['filter on a.b.c is not on the base table a.d', 'simple', false, 'filters'],
    ['unsupported filter condition Like', 'simple', false, 'filters'],
    ['base table must be specified', 'simple', true, 'tblName']
  ] as const)('%s', (message, type, creating, field) => {
    expect(saveErrorField(message, type, creating)).toBe(field);
  });

  it.each([
    ['Timeout', 'simple', true],
    ["metric 'numerator metric' is broken: column x not found", 'ratio', true],
    ['a ratio metric cannot use itself as a component; components must be other, simple metrics', 'ratio', false],
    ['numerator metric 3 not found', 'simple', true],
    ["invalid metric name 'X'", 'simple', false]
  ] as const)('leaves %j to the top of the form', (message, type, creating) => {
    expect(saveErrorField(message, type, creating)).toBeUndefined();
  });
});
