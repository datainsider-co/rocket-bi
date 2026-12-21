import { describe, expect, it } from 'vitest';
import { metricFormSchema, type FormChecks } from './metricFormSchema.utils';
import { formValuesOf, type MetricFormValues } from './metricForm.utils';
import { aForm } from './testing';

const ALL: FormChecks = { code: true, definition: true };

/** The messages by field path, as the form shows them. */
function problems(values: MetricFormValues, checks = ALL): Record<string, string> {
  const result = metricFormSchema(checks).safeParse(values);
  return Object.fromEntries((result.error?.issues ?? []).map(issue => [issue.path.join('.'), issue.message]));
}

describe('metricFormSchema', () => {
  it('accepts a complete metric of either type', () => {
    expect(problems(aForm())).toEqual({});
    expect(problems(aForm({ type: 'ratio', numeratorId: 3, denominatorId: 3, dbName: '', tblName: '', formula: '' }))).toEqual({});
  });

  it('names everything a new simple metric lacks at once', () => {
    expect(Object.keys(problems(formValuesOf())).sort()).toEqual(['dbName', 'displayName', 'formula', 'name', 'tblName']);
  });

  it.each(['2abc', 'Revenue', 'doanh thu', '_x', 'a'.repeat(64)])('refuses the code %j', name => {
    expect(problems(aForm({ name }))['name']).toMatch(/lowercase/);
  });

  it('refuses a ratio without a denominator, whatever is left on the simple side', () => {
    expect(problems(aForm({ type: 'ratio', numeratorId: 3, formula: '' }))).toEqual({ denominatorId: 'Denominator is required!' });
  });

  it.each(['', 'US', 'DOLLARS', 'U5D'])('refuses the currency code %j', currencyCode => {
    expect(problems(aForm({ format: 'currency', currencyCode }))).toHaveProperty('currencyCode');
  });

  it('does not look at the currency code of another format', () => {
    expect(problems(aForm({ format: 'percent', currencyCode: 'x' }))).toEqual({});
  });

  it('needs a value for every target, and dates in order', () => {
    const targets = [
      { grain: 'month', value: null, validFrom: '', validTo: '' },
      { grain: 'year', value: 1, validFrom: '2026-02-01', validTo: '2026-01-31' },
      { grain: 'year', value: 0, validFrom: '2026-01-01', validTo: '2026-01-01' },
      { grain: 'year', value: -1, validFrom: '2026-01-01', validTo: '' }
    ];

    expect(Object.keys(problems(aForm({ targets })))).toEqual(['targets.0.value', 'targets.1.validTo']);
  });

  it('leaves out what the form shows but does not save', () => {
    const unreadable = { ...formValuesOf(), displayName: 'Revenue', name: 'Old Name' };

    expect(problems(unreadable, { code: false, definition: false })).toEqual({});
  });
});
