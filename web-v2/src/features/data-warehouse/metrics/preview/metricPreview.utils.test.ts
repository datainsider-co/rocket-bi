import { describe, expect, it } from 'vitest';
import type { JsonObject } from '@/core/json/json';
import { definitionOf, type MetricDefinition } from '@/core/semantic/MetricDefinition';
import { aMetric, definitionJson } from '../testing';
import {
  changeOf,
  changeText,
  comparisonOf,
  definitionKeyOf,
  definitionOfKey,
  lastMonthPeriods,
  previewPeriodsOf,
  previewResultOf,
  previewStateOf,
  type PreviewPeriod,
  type PreviewValues
} from './metricPreview.utils';

const NOW = new Date(2026, 11, 16);
const simple = (overrides: JsonObject = {}) => definitionOf(definitionJson(overrides)) as MetricDefinition;
const RATIO: MetricDefinition = { kind: 'ratio', numeratorId: 1, denominatorId: 2 };

const answer = (cell: unknown) => ({ data: { headers: ['preview'], records: [[cell]] }, error: null });
const failure = (message: string) => ({ error: new Error(message) });
const loading = { error: null };

describe('lastMonthPeriods', () => {
  it('gives whole months, oldest first, ending with the one before now', () => {
    expect(lastMonthPeriods(NOW, 6)).toEqual([
      { label: 'Jun 2026', range: { from: '2026-06-01', to: '2026-07-01' } },
      { label: 'Jul 2026', range: { from: '2026-07-01', to: '2026-08-01' } },
      { label: 'Aug 2026', range: { from: '2026-08-01', to: '2026-09-01' } },
      { label: 'Sep 2026', range: { from: '2026-09-01', to: '2026-10-01' } },
      { label: 'Oct 2026', range: { from: '2026-10-01', to: '2026-11-01' } },
      { label: 'Nov 2026', range: { from: '2026-11-01', to: '2026-12-01' } }
    ]);
  });

  it('goes back into the year before in January', () => {
    expect(lastMonthPeriods(new Date(2026, 0, 31), 2)).toEqual([
      { label: 'Nov 2025', range: { from: '2025-11-01', to: '2025-12-01' } },
      { label: 'Dec 2025', range: { from: '2025-12-01', to: '2026-01-01' } }
    ]);
  });

  it('does not skip a short month on the 31st', () => {
    expect(lastMonthPeriods(new Date(2026, 4, 31), 3).map(period => period.label)).toEqual(['Feb 2026', 'Mar 2026', 'Apr 2026']);
  });
});

describe('previewPeriodsOf', () => {
  const byId = (denominator: JsonObject) =>
    new Map([
      [1, aMetric({ id: 1 })],
      [2, aMetric({ id: 2, definition: definitionJson(denominator) })]
    ]);

  it('takes the last six months of a simple definition', () => {
    expect(previewPeriodsOf(simple(), new Map(), NOW)).toEqual(lastMonthPeriods(NOW, 6));
  });

  it('takes all data of a simple definition without a time field', () => {
    expect(previewPeriodsOf(simple({ time_field: undefined }), new Map(), NOW)).toEqual([{ label: 'All data' }]);
  });

  it('takes the last month of a ratio', () => {
    expect(previewPeriodsOf(RATIO, byId({}), NOW)).toEqual(lastMonthPeriods(NOW, 1));
  });

  it('takes all data of a ratio with a component without a time field', () => {
    expect(previewPeriodsOf(RATIO, byId({ time_field: undefined }), NOW)).toEqual([{ label: 'All data' }]);
  });

  it('takes the last month of a ratio whose components are unknown: the server then says what is wrong', () => {
    expect(previewPeriodsOf(RATIO, new Map(), NOW)).toEqual(lastMonthPeriods(NOW, 1));
  });
});

describe('previewResultOf', () => {
  const months: PreviewPeriod[] = lastMonthPeriods(NOW, 3);

  it('gives the last month as the headline and a point per month', () => {
    expect(previewResultOf(months, [answer(10), answer('20.5'), answer(30)])).toEqual({
      kind: 'values',
      headline: { label: 'Nov 2026', isLoading: false, value: 30 },
      months: [
        { label: 'Sep 2026', value: 10 },
        { label: 'Oct 2026', value: 20.5 },
        { label: 'Nov 2026', value: 30 }
      ]
    });
  });

  it('leaves a month without data empty and keeps a 0', () => {
    const result = previewResultOf(months, [answer(null), answer(0), answer(null)]) as PreviewValues;

    expect(result.months?.map(month => month.value)).toEqual([null, 0, null]);
    expect(result.headline).toEqual({ label: 'Nov 2026', isLoading: false, reason: 'No data in Nov 2026' });
  });

  it('gives a single period no series', () => {
    expect(previewResultOf([{ label: 'All data' }], [answer(7)])).toEqual({
      kind: 'values',
      headline: { label: 'All data', isLoading: false, value: 7 }
    });
  });

  it('says there is no data at all when all data gives nothing', () => {
    expect(previewResultOf([{ label: 'All data' }], [answer(null)])).toEqual({
      kind: 'values',
      headline: { label: 'All data', isLoading: false, reason: 'No data' }
    });
  });

  it('gives nothing until every period is answered, nor when none was asked for', () => {
    expect(previewResultOf(months, [answer(1), loading, failure('nope')])).toBeUndefined();
    expect(previewResultOf([], [])).toBeUndefined();
  });

  it('gives one error when every period failed', () => {
    expect(previewResultOf(months, months.map(() => failure('table sales.nope not found')))).toEqual({
      kind: 'failed',
      message: 'table sales.nope not found'
    });
  });

  it('keeps the months that were answered and names the others, with one message', () => {
    expect(previewResultOf(months, [failure('timed out'), failure('too many queries'), answer(30)])).toEqual({
      kind: 'values',
      headline: { label: 'Nov 2026', isLoading: false, value: 30 },
      months: [
        { label: 'Sep 2026', value: null },
        { label: 'Oct 2026', value: null },
        { label: 'Nov 2026', value: 30 }
      ],
      error: { message: 'timed out', labels: ['Sep 2026', 'Oct 2026'] }
    });
  });

  it('keeps an answer whose refresh failed', () => {
    expect(previewResultOf([{ label: 'All data' }], [{ ...answer(7), ...failure('timed out') }])).toMatchObject({ kind: 'values', headline: { value: 7 } });
  });
});

describe('changeOf', () => {
  it.each([
    [100, 110, 0.1],
    [200, 193, -0.035],
    [100, 100, 0],
    [100, 0, -1],
    [-100, -50, 0.5]
  ])('from %d to %d is %d', (running, value, change) => {
    expect(changeOf(running, value)).toBeCloseTo(change, 10);
  });

  it.each([
    [0, 110],
    [undefined, 110],
    [100, undefined]
  ])('is missing from %s to %s', (running, value) => {
    expect(changeOf(running, value)).toBeUndefined();
  });
});

describe('changeText', () => {
  it.each([
    [0.1, '+10%'],
    [-0.035, '-3.5%'],
    [0, '0%'],
    [-0.00001, '0%'],
    [12.5, '+1,250%']
  ])('writes %d as %s', (change, text) => {
    expect(changeText(change)).toBe(text);
  });
});

describe('comparisonOf', () => {
  const month = (value?: number) => ({ label: 'Nov 2026', isLoading: false, value });

  it('gives the running value with the change from it', () => {
    expect(comparisonOf(month(100), month(150))).toEqual({ running: month(100), change: 0.5 });
  });

  it('gives no change without both values', () => {
    expect(comparisonOf(month(), month(150)).change).toBeUndefined();
    expect(comparisonOf(month(100), month()).change).toBeUndefined();
  });
});

describe('definitionKeyOf', () => {
  it('is the same for two objects that mean the same, and reads back', () => {
    expect(definitionKeyOf(simple())).toBe(definitionKeyOf(simple()));
    expect(definitionKeyOf(simple())).not.toBe(definitionKeyOf(simple({ aggregation: 'AVG' })));
    expect(definitionOfKey(definitionKeyOf(simple()))).toEqual(simple());
    expect(definitionOfKey(definitionKeyOf(RATIO))).toEqual(RATIO);
  });

  it('is missing without a definition', () => {
    expect(definitionKeyOf(undefined)).toBeUndefined();
    expect(definitionOfKey(undefined)).toBeUndefined();
  });
});

describe('previewStateOf', () => {
  const values = (value: number): PreviewValues => ({ kind: 'values', headline: { label: 'All data', isLoading: false, value } });

  it('is incomplete without a definition, whatever was shown', () => {
    expect(previewStateOf(false, undefined, values(1))).toEqual({ kind: 'incomplete' });
  });

  it('gives the answer to the definition', () => {
    expect(previewStateOf(true, values(2), values(1))).toEqual({ ...values(2), isUpdating: false });
    expect(previewStateOf(true, { kind: 'failed', message: 'nope' }, values(1))).toEqual({ kind: 'failed', message: 'nope' });
  });

  it('marks the numbers of the definition before while there is no answer', () => {
    expect(previewStateOf(true, undefined, values(1))).toEqual({ ...values(1), isUpdating: true });
  });

  it('is loading when there is nothing to keep, an error included', () => {
    expect(previewStateOf(true, undefined, undefined)).toEqual({ kind: 'loading' });
    expect(previewStateOf(true, undefined, { kind: 'failed', message: 'nope' })).toEqual({ kind: 'loading' });
  });
});
