import { describe, expect, it } from 'vitest';
import { monthValueOf } from './monthValue.utils';

const LABEL = 'Nov 2026';
const answer = (cell: unknown) => ({ data: { headers: ['revenue'], records: [[cell]] }, error: null });

describe('monthValueOf', () => {
  it('gives the value the server answered', () => {
    expect(monthValueOf(LABEL, undefined, answer(120))).toEqual({ label: LABEL, isLoading: false, value: 120 });
  });

  it('gives 0 as a value, not as missing', () => {
    expect(monthValueOf(LABEL, undefined, answer(0))).toEqual({ label: LABEL, isLoading: false, value: 0 });
  });

  it('says there is no data when the month has no rows', () => {
    expect(monthValueOf(LABEL, undefined, answer(null))).toEqual({ label: LABEL, isLoading: false, reason: 'No data in Nov 2026' });
  });

  it('gives the error the query failed with', () => {
    expect(monthValueOf(LABEL, undefined, { error: new Error('table sales.orders not found') })).toEqual({
      label: LABEL,
      isLoading: false,
      reason: 'table sales.orders not found'
    });
  });

  it('is loading until there is an answer', () => {
    expect(monthValueOf(LABEL, undefined, { error: null })).toEqual({ label: LABEL, isLoading: true });
  });

  it('gives the reason a metric was not asked for, whatever the query holds', () => {
    const unavailable = { label: LABEL, isLoading: false, reason: 'This metric has no time field' };

    expect(monthValueOf(LABEL, 'This metric has no time field', { error: null })).toEqual(unavailable);
    expect(monthValueOf(LABEL, 'This metric has no time field', answer(120))).toEqual(unavailable);
  });
});
