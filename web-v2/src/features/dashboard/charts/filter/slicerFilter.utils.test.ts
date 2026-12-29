import { describe, expect, it } from 'vitest';
import type { TableResponse } from '@/core/query/VisualizationResponse';
import { dayAt, dayIndexOf, slicerBounds, slicerKind, slicerRangeOf, slicerToControl } from './slicerFilter.utils';

const column = (fieldType: string, scalar?: string) => ({
  values: [{ function: { class_name: 'min', field: { field_type: fieldType }, ...(scalar && { scalar_function: { class_name: scalar } }) } }]
});
const table = (records: unknown[][]): TableResponse => ({ kind: 'table', headers: ['label', 'value'], records, total: records.length });

describe('slicerKind', () => {
  it.each([
    ['a number column', column('double'), 'number'],
    ['a date column', column('DateTime', 'datetime_to_millis'), 'date'],
    ['a year of a date column', column('datetime', 'to_year'), 'date_part'],
    ['a month of year of a date column', column('date', 'to_month'), 'date_part'],
    ['a numbered month of a date column', column('date', 'to_month_num'), 'date'],
    ['no column, number by default', { values: [] }, 'number'],
    ['no column, set to dates', { values: [], options: { options: { dynamic_settings: { is_number: false } } } }, 'date']
  ])('%s', (_, setting, kind) => {
    expect(slicerKind(setting)).toBe(kind);
  });
});

describe('slicerBounds', () => {
  it('reads the queried min and max', () => {
    expect(slicerBounds(table([[9.33, 668.27]]), {}, 'number')).toEqual([9.33, 668.27]);
  });

  it('falls back to the configured ends, then zero', () => {
    expect(slicerBounds(table([]), { from: { value: 1 }, to: { value: 9 } }, 'number')).toEqual([1, 9]);
    expect(slicerBounds(table([]), {}, 'number')).toEqual([0, 0]);
    expect(slicerBounds(table([]), { from: { value: 5 } }, 'number')).toEqual([5, 5]);
  });

  it('reads the dates of a slicer without column, stored as millis', () => {
    const from = new Date(2026, 0, 1).getTime();
    const to = new Date(2026, 4, 10, 23, 59, 59, 999).getTime();
    expect(slicerBounds(table([]), { from: { value: from }, to: { value: to } }, 'date')).toEqual([from, to]);
  });
});

describe('slicerRangeOf', () => {
  const bounds = [0, 100] as const;

  it('reads numbers and dates from the control', () => {
    expect(slicerRangeOf({ min_value: ['10'], max_value: ['20'] }, bounds, 'number')).toEqual([10, 20]);
    const [from] = slicerRangeOf({ min_value: ['2020-01-02 00:00:00'], max_value: ['2020-02-01 23:59:59'] }, bounds, 'date');
    expect(new Date(from).getDate()).toBe(2);
  });

  it('uses the bounds for missing or bad values and orders the ends', () => {
    expect(slicerRangeOf(undefined, bounds, 'number')).toEqual([0, 100]);
    expect(slicerRangeOf({ min_value: ['x'] }, bounds, 'number')).toEqual([0, 100]);
    expect(slicerRangeOf({ min_value: ['80'], max_value: ['20'] }, bounds, 'number')).toEqual([20, 80]);
  });
});

describe('dayIndexOf / dayAt', () => {
  const first = new Date(2026, 0, 1, 13, 20).getTime();

  it.each([
    ['the first day, before the first time', new Date(2026, 0, 1), 0],
    ['the first day, at its end', new Date(2026, 0, 1, 23, 59, 59, 999), 0],
    ['the next day', new Date(2026, 0, 2), 1],
    ['the day before', new Date(2025, 11, 31, 23, 59), -1],
    ['another season', new Date(2026, 6, 1, 8), 181]
  ])('counts %s', (_, time, index) => {
    expect(dayIndexOf(time.getTime(), first)).toBe(index);
  });

  it('finds the start of each day of a year, clock changes included', () => {
    for (let index = 0; index <= 365; index++) {
      const start = dayAt(index, first);
      expect(start).toBe(new Date(2026, 0, 1 + index).getTime());
      expect(dayIndexOf(start, first)).toBe(index);
    }
  });
});

describe('slicerToControl', () => {
  it('clears a range covering everything', () => {
    expect(slicerToControl([0, 100], [0, 100], 'number')).toEqual({});
  });

  it.each([
    ['the end of the last day', new Date(2026, 4, 10, 23, 59, 59, 999)],
    ['the afternoon', new Date(2026, 4, 10, 16, 45)]
  ])('clears dates from the first day to the last, whose bound is in %s', (_, last) => {
    const bounds = [new Date(2026, 0, 1, 9).getTime(), last.getTime()] as const;
    const picked = (from: number, to: number) => [new Date(2026, 0, from).getTime(), new Date(2026, 4, to).getTime()] as const;
    expect(slicerToControl(picked(1, 10), bounds, 'date')).toEqual({});
    expect(slicerToControl(picked(2, 10), bounds, 'date')).toEqual({ min_value: ['2026-01-02 00:00:00'], max_value: ['2026-05-10 23:59:59'] });
    expect(slicerToControl(picked(1, 9), bounds, 'date')).toEqual({ min_value: ['2026-01-01 00:00:00'], max_value: ['2026-05-09 23:59:59'] });
  });

  it('sends numbers as they are and dates as whole days', () => {
    expect(slicerToControl([10, 100], [0, 100], 'number')).toEqual({ min_value: ['10'], max_value: ['100'] });
    const start = new Date(2020, 0, 2, 13).getTime();
    expect(slicerToControl([start, start], [0, Number.MAX_SAFE_INTEGER], 'date')).toEqual({
      min_value: ['2020-01-02 00:00:00'],
      max_value: ['2020-01-02 23:59:59']
    });
  });
});
