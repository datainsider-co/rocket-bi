import { describe, expect, it } from 'vitest';
import type { JsonObject } from '@/core/json/json';
import { aMetricDetail, definitionJson } from '../testing';
import { aForm } from './testing';
import { cleanSynonyms, editedDefinitionOf, formatOf, formValuesOf, isUnsaved, targetsOf } from './metricForm.utils';

const NET = definitionJson({
  measure: { class_name: 'binary', op: '-', left: { class_name: 'column', column: 'amount' }, right: { class_name: 'column', column: 'discount' } }
});
const withPending = (overrides: JsonObject = {}) => aMetricDetail({ pending_version_id: 12, pending_definition: NET, ...overrides });
const draftOnly = () =>
  aMetricDetail({ status: 'draft', published_version_id: undefined, definition: undefined, draft_definition: definitionJson({ time_field: undefined }) });

describe('editedDefinitionOf', () => {
  it('is the version that runs when nothing is pending', () => {
    expect(editedDefinitionOf(aMetricDetail())).toMatchObject({ measure: { kind: 'column', column: 'amount' } });
  });

  it('is the pending version when there is one', () => {
    expect(editedDefinitionOf(withPending())).toMatchObject({ measure: { kind: 'binary', op: '-' } });
  });

  it('is the draft of a metric never certified', () => {
    expect(editedDefinitionOf(draftOnly())).toMatchObject({ kind: 'simple', timeField: undefined });
  });

  it('does not fall back to the running version when the pending one cannot be read', () => {
    expect(editedDefinitionOf(withPending({ pending_definition: { class_name: 'cumulative' } }))).toBeUndefined();
  });
});

describe('formValuesOf', () => {
  it('is empty for a new metric', () => {
    expect(formValuesOf()).toMatchObject({ displayName: '', name: '', type: 'simple', dbName: '', tblName: '', formula: '', filters: [], timeField: '' });
  });

  it('reads a simple metric, its formula as text', () => {
    expect(formValuesOf(aMetricDetail({ targets: [{ grain: 'month', value: 5, valid_from: '2026-01-01' }] }))).toEqual({
      displayName: 'Revenue',
      name: 'revenue',
      type: 'simple',
      dbName: 'sales',
      tblName: 'orders',
      aggregation: 'SUM',
      formula: 'amount',
      filters: [],
      timeField: 'created_at',
      numeratorId: null,
      denominatorId: null,
      format: 'currency',
      currencyCode: 'USD',
      direction: 'up_is_good',
      description: 'Money in',
      synonyms: ['sales'],
      targets: [{ grain: 'month', value: 5, validFrom: '2026-01-01', validTo: '' }]
    });
  });

  it('starts from the pending definition when there is one', () => {
    expect(formValuesOf(withPending()).formula).toBe('amount - discount');
  });

  it('reads a ratio', () => {
    const ratio = aMetricDetail({ definition: { class_name: 'ratio', numerator_id: 3, denominator_id: 4 }, format: 'percent' });

    expect(formValuesOf(ratio)).toMatchObject({ type: 'ratio', numeratorId: 3, denominatorId: 4, formula: '', format: 'percent' });
  });

  it('reads a simple metric without a time field', () => {
    expect(formValuesOf(draftOnly()).timeField).toBe('');
  });

  it.each([
    [undefined, 'number', 'USD'],
    ['bps', 'number', 'USD'],
    ['currency:vnd', 'currency', 'VND'],
    ['currency:', 'currency', ''],
    ['currency:dollars', 'currency', 'DOLLARS']
  ])('reads the stored format %j as %s %j', (format, kind, currencyCode) => {
    expect(formValuesOf(aMetricDetail({ format }))).toMatchObject({ format: kind, currencyCode });
  });

  it('leaves the definition part empty when it cannot be read', () => {
    expect(formValuesOf(aMetricDetail({ definition: { class_name: 'cumulative' } }))).toMatchObject({ displayName: 'Revenue', dbName: '', formula: '' });
  });
});

describe('formatOf', () => {
  it.each([
    ['number', 'USD', 'number'],
    ['percent', 'USD', 'percent'],
    ['currency', ' vnd ', 'currency:VND']
  ] as const)('%s %j → %s', (format, currencyCode, text) => {
    expect(formatOf({ format, currencyCode })).toBe(text);
  });
});

describe('cleanSynonyms', () => {
  it('drops blanks, spaces around and repeats', () => {
    expect(cleanSynonyms([' sales', 'sales', '', '  ', 'turnover '])).toEqual(['sales', 'turnover']);
  });
});

describe('targetsOf', () => {
  it('leaves out dates not given', () => {
    expect(targetsOf([{ grain: 'month', value: 0, validFrom: '', validTo: '2026-12-31' }])).toStrictEqual([{ grain: 'month', value: 0, validTo: '2026-12-31' }]);
  });

  it('leaves out a row without a value', () => {
    expect(targetsOf([{ grain: 'month', value: null, validFrom: '', validTo: '' }])).toEqual([]);
  });
});

describe('isUnsaved', () => {
  const status = { class_name: 'table_field', db_name: 'sales', tbl_name: 'orders', field_name: 'status', field_type: 'string' };
  const paid = { class_name: 'equal', field: status, value: 'paid' };

  it('is false for the same values', () => {
    expect(isUnsaved(aForm(), aForm())).toBe(false);
  });

  it('is false when the filters only went through the editor', () => {
    expect(isUnsaved(aForm({ filters: [{ class_name: 'and', conditions: [paid] }] }), aForm({ filters: [paid] }))).toBe(false);
  });

  it('is false for spaces around a text', () => {
    expect(isUnsaved(aForm({ formula: 'amount ', displayName: ' Revenue' }), aForm())).toBe(false);
  });

  it.each([
    { displayName: 'Net revenue' },
    { formula: 'amount - cost' },
    { timeField: '' },
    { numeratorId: 3 },
    { type: 'ratio' as const },
    { filters: [paid] },
    { targets: [{ grain: 'month', value: null, validFrom: '', validTo: '' }] }
  ])('is true after %j', change => {
    expect(isUnsaved(aForm(change), aForm())).toBe(true);
  });
});
