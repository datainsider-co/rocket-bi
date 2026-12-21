import { describe, expect, it } from 'vitest';
import { Metric } from '@/core/semantic/Metric';
import type { MeasureExpr, MeasureOperator, MetricDefinition, SimpleDefinition } from '@/core/semantic/MetricDefinition';
import {
  ADMIN_ROLE_ID,
  definitionSummary,
  definitionUnavailableReason,
  formatMetricValue,
  formulaText,
  isOrgAdmin,
  lastFullMonth,
  lastFullMonths,
  METRIC_NAME_PATTERN,
  metricNameOf,
  metricTitle,
  metricValueOf,
  parseFormat,
  ratioWarnings,
  sameFormulaText,
  valueUnavailableReason
} from './metrics.utils';
import { aMetric } from './testing';

const col = (column: string): MeasureExpr => ({ kind: 'column', column });
const num = (value: number): MeasureExpr => ({ kind: 'number', value });
const bin = (left: MeasureExpr, op: MeasureOperator, right: MeasureExpr): MeasureExpr => ({ kind: 'binary', op, left, right });
const [a, b, c] = [col('a'), col('b'), col('c')];

const REVENUE: SimpleDefinition = {
  kind: 'simple',
  dbName: 'sales',
  tblName: 'orders',
  measure: bin(col('amount'), '-', col('discount')),
  aggregation: 'SUM',
  filters: [],
  timeField: 'created_at'
};
const TIMELESS: SimpleDefinition = { ...REVENUE, timeField: undefined };
const RATIO: MetricDefinition = { kind: 'ratio', numeratorId: 1, denominatorId: 2 };
const leaf = (value: string) => ({ class_name: 'equal', field: { class_name: 'table_field', field_name: 'status' }, value });

function metricOf(fields: Partial<Metric>): Metric {
  return Object.assign(new Metric(), fields);
}

describe('isOrgAdmin', () => {
  it.each([
    [[12, ADMIN_ROLE_ID], true],
    [[10], false],
    [[], false]
  ])('roles %j → %s', (roles, expected) => {
    expect(isOrgAdmin(roles)).toBe(expected);
  });
});

describe('formulaText', () => {
  it.each<[MeasureExpr, string]>([
    [col('amount'), 'amount'],
    [num(1.5), '1.5'],
    [bin(bin(col('amount'), '-', col('discount')), '*', num(2)), '(amount - discount) * 2'],
    [bin(col('amount'), '-', bin(col('discount'), '*', num(2))), 'amount - discount * 2'],
    [bin(bin(a, '-', b), '-', c), 'a - b - c'],
    [bin(a, '-', bin(b, '-', c)), 'a - (b - c)'],
    [bin(a, '+', bin(b, '+', c)), 'a + (b + c)'],
    [bin(bin(a, '/', b), '*', c), 'a / b * c'],
    [bin(a, '/', bin(b, '*', c)), 'a / (b * c)'],
    [bin(a, '*', bin(b, '/', c)), 'a * (b / c)'],
    [bin(bin(a, '*', b), '+', bin(b, '/', c)), 'a * b + b / c'],
    [bin(bin(a, '+', b), '/', bin(b, '-', c)), '(a + b) / (b - c)']
  ])('keeps only the parentheses the tree needs (%#)', (expr, text) => {
    expect(formulaText(expr)).toBe(text);
  });

  it.each([
    [1e21, '1000000000000000000000'],
    [1.25e22, '12500000000000000000000'],
    [1e-7, '0.0000001'],
    [1.5e-10, '0.00000000015'],
    [0.1, '0.1'],
    [0, '0'],
    [-0, '0']
  ])('prints %d without an exponent', (value, text) => {
    expect(formulaText(num(value))).toBe(text);
  });

  it.each<[MeasureExpr, string]>([
    [num(-5), '0 - 5'],
    [bin(a, '-', num(-5)), 'a - (0 - 5)'],
    [bin(num(-5), '*', a), '(0 - 5) * a'],
    [bin(a, '+', num(-1e-7)), 'a + (0 - 0.0000001)']
  ])('writes a negative number as a subtraction (%#)', (expr, text) => {
    expect(formulaText(expr)).toBe(text);
  });
});

describe('definitionSummary', () => {
  const names = new Map([
    [1, 'Revenue'],
    [2, 'Orders']
  ]);

  it.each<[MetricDefinition | undefined, string]>([
    [REVENUE, 'SUM(amount - discount)'],
    [{ ...REVENUE, filters: [leaf('a')] }, 'SUM(amount - discount) · 1 filter'],
    [{ ...REVENUE, filters: [{ class_name: 'and', conditions: [leaf('a'), leaf('b')] }] }, 'SUM(amount - discount) · 2 filters'],
    [{ ...REVENUE, aggregation: 'COUNT_DISTINCT', measure: col('customer_id') }, 'COUNT DISTINCT(customer_id)'],
    [RATIO, 'Revenue ÷ Orders'],
    [{ kind: 'ratio', numeratorId: 1, denominatorId: 9 }, 'Revenue ÷ #9'],
    [undefined, '—']
  ])('sums up definition %#', (definition, text) => {
    expect(definitionSummary(definition, names)).toBe(text);
  });
});

describe('lastFullMonth', () => {
  it.each([
    [new Date(2026, 11, 15), { from: '2026-11-01', to: '2026-12-01', label: 'Nov 2026' }],
    [new Date(2027, 0, 3), { from: '2026-12-01', to: '2027-01-01', label: 'Dec 2026' }],
    [new Date(2026, 2, 31, 23, 59, 59), { from: '2026-02-01', to: '2026-03-01', label: 'Feb 2026' }],
    [new Date(2026, 4, 1, 0, 0, 0), { from: '2026-04-01', to: '2026-05-01', label: 'Apr 2026' }]
  ])('%s', (now, expected) => {
    expect(lastFullMonth(now)).toEqual(expected);
  });
});

describe('lastFullMonths', () => {
  it.each([
    [new Date(2026, 11, 15), 6, { from: '2026-06-01', to: '2026-12-01' }],
    [new Date(2027, 1, 28), 6, { from: '2026-08-01', to: '2027-02-01' }],
    [new Date(2026, 11, 15), 1, { from: '2026-11-01', to: '2026-12-01' }],
    [new Date(2026, 5, 30), 24, { from: '2024-06-01', to: '2026-06-01' }]
  ])('%s, %i months', (now, count, expected) => {
    expect(lastFullMonths(now, count)).toEqual(expected);
  });

  it('does not change the date it is given', () => {
    const now = new Date(2026, 11, 15);
    lastFullMonths(now, 6);
    expect(now).toEqual(new Date(2026, 11, 15));
  });
});

describe('definitionUnavailableReason', () => {
  const orders = metricOf({ id: 2, displayName: 'Orders', definition: REVENUE });

  it.each<[string, MetricDefinition | undefined, Metric[], string | undefined]>([
    ['a simple definition with a time field', REVENUE, [], undefined],
    ['a simple definition without one', TIMELESS, [], 'This metric has no time field'],
    ['no definition', undefined, [], "This metric's definition can't be read"],
    ['a ratio of metrics with time fields', RATIO, [metricOf({ id: 1, definition: REVENUE }), orders], undefined],
    ['a ratio with a timeless part', RATIO, [metricOf({ id: 1, name: 'revenue', definition: TIMELESS }), orders], '"revenue" has no time field'],
    ['a draft part, known by its draft only', RATIO, [metricOf({ id: 2, displayName: 'Orders', draftDefinition: TIMELESS })], '"Orders" has no time field'],
    ['a broken part', RATIO, [metricOf({ id: 1, displayName: 'Revenue', status: 'broken', definition: REVENUE }), orders], '"Revenue" is broken'],
    ['a ratio whose parts are not loaded', RATIO, [], undefined],
    ['a part whose definition is not recognised', RATIO, [metricOf({ id: 1, displayName: 'Revenue' }), orders], undefined]
  ])('%s', (_case, definition, metrics, reason) => {
    expect(definitionUnavailableReason(definition, new Map(metrics.map(metric => [metric.id, metric])))).toBe(reason);
  });
});

describe('valueUnavailableReason', () => {
  const none = new Map<number, Metric>();

  it.each<[string, Partial<Metric>, string | undefined]>([
    ['a broken metric', { status: 'broken', brokenReason: 'column orders.cost is gone', definition: REVENUE }, 'column orders.cost is gone'],
    ['a broken metric without a reason', { status: 'broken', definition: REVENUE }, 'This metric is broken'],
    ['a certified metric', { status: 'certified', definition: REVENUE }, undefined],
    ['a metric without a time field', { definition: TIMELESS }, 'This metric has no time field'],
    ['a draft with only its draft definition', { draftDefinition: REVENUE }, undefined],
    ['no definition', {}, "This metric's definition can't be read"]
  ])('%s', (_case, fields, reason) => {
    expect(valueUnavailableReason(metricOf(fields), none)).toBe(reason);
  });
});

describe('parseFormat', () => {
  it.each([
    [undefined, { kind: 'number' }],
    ['', { kind: 'number' }],
    ['number', { kind: 'number' }],
    ['anything', { kind: 'number' }],
    ['percent', { kind: 'percent' }],
    ['currency:VND', { kind: 'currency', code: 'VND' }],
    ['currency:XYZ1', { kind: 'currency', code: 'XYZ1' }]
  ])('%j', (format, expected) => {
    expect(parseFormat(format)).toEqual(expected);
  });
});

describe('formatMetricValue', () => {
  it.each<[number | null | undefined, string | undefined, string]>([
    [1234567.8, undefined, '1,234,567.8'],
    [1234.5678, 'number', '1,234.57'],
    [0, 'number', '0'],
    [0.000421, 'number', '0.000421'],
    [-0.04567, 'number', '-0.0457'],
    [0.123, 'percent', '12.3%'],
    [0.12345, 'percent', '12.3%'],
    [0.5, 'percent', '50%'],
    [1234567.8, 'currency:VND', '₫1,234,568'],
    [1234.5, 'currency:USD', '$1,234.50'],
    [1234567.8, 'currency:XYZ1', '1,234,567.8'],
    [1234567.8, 'currency:', '1,234,567.8'],
    [null, 'percent', '—'],
    [undefined, undefined, '—'],
    [Number.NaN, 'number', '—'],
    [Number.POSITIVE_INFINITY, 'currency:USD', '—']
  ])('%d as %s', (value, format, text) => {
    expect(formatMetricValue(value, format)).toBe(text);
  });
});

describe('metricValueOf', () => {
  it.each<[string, unknown[][], number | null]>([
    ['one number', [[150.5]], 150.5],
    ['zero', [[0]], 0],
    ['the value after a dimension', [['2026-Nov', 20]], 20],
    ['the first record', [[1], [2]], 1],
    ['a number in text', [['1234.5']], 1234.5],
    ['an exponent in text', [['1.5E7']], 15_000_000],
    ['no row', [], null],
    ['an empty row', [[]], null],
    ['null', [[null]], null],
    ['"NaN"', [['NaN']], null],
    ['"Infinity"', [['Infinity']], null],
    ['blank text', [[' ']], null],
    ['other text', [['n/a']], null],
    ['another type', [[true]], null]
  ])('%s', (_case, records, value) => {
    expect(metricValueOf({ headers: [], records })).toBe(value);
  });
});

describe('metricNameOf', () => {
  it.each([
    ['Doanh thu thuần', 'doanh_thu_thuan'],
    ['Đơn hàng đã hủy', 'don_hang_da_huy'],
    ['2024 Revenue', 'm_2024_revenue'],
    ['  Profit -- margin (%) ', 'profit_margin'],
    ['_hidden_', 'hidden'],
    ['Revenue2024', 'revenue2024'],
    ['Café', 'cafe'],
    ['a'.repeat(70), 'a'.repeat(63)],
    ['9'.repeat(70), `m_${'9'.repeat(61)}`]
  ])('names %j as the server does', (displayName, name) => {
    expect(metricNameOf(displayName)).toBe(name);
    expect(name).toMatch(METRIC_NAME_PATTERN);
  });

  it.each(['', '   ', '%%%', '___', '売上'])('has no name for %j', displayName => {
    expect(metricNameOf(displayName)).toBe('');
  });
});

describe('METRIC_NAME_PATTERN', () => {
  it.each(['', '2abc', '_abc', 'Abc', 'a-b', 'a\n', 'a'.repeat(64)])('rejects %j', name => {
    expect(name).not.toMatch(METRIC_NAME_PATTERN);
  });
});

describe('ratioWarnings', () => {
  const visits = { ...REVENUE, tblName: 'visits' };

  it.each<[string, SimpleDefinition | undefined, SimpleDefinition | undefined, string[]]>([
    ['one table, both with time', REVENUE, REVENUE, []],
    ['another table', REVENUE, visits, ['different_tables']],
    ['another database', REVENUE, { ...REVENUE, dbName: 'web' }, ['different_tables']],
    ['no time field', REVENUE, TIMELESS, ['no_time_field']],
    ['both', TIMELESS, visits, ['different_tables', 'no_time_field']],
    ['one part picked', REVENUE, undefined, []],
    ['one timeless part picked', undefined, TIMELESS, ['no_time_field']],
    ['nothing picked', undefined, undefined, []]
  ])('%s', (_case, numerator, denominator, warnings) => {
    expect(ratioWarnings(numerator, denominator)).toEqual(warnings);
  });
});

describe('sameFormulaText', () => {
  it.each([
    [0, '0 widgets with the same formula'],
    [1, '1 widget with the same formula'],
    [12, '12 widgets with the same formula']
  ])('%d → %s', (widgetCount, text) => {
    expect(sameFormulaText({ widgetCount, widgetIds: [], dashboardIds: [] })).toBe(text);
  });

  it('is undefined for a metric no scan has counted', () => {
    expect(sameFormulaText(undefined)).toBeUndefined();
  });
});

describe('metricTitle', () => {
  it('is the display name, else the name', () => {
    expect(metricTitle(aMetric())).toBe('Revenue');
    expect(metricTitle(aMetric({ display_name: '' }))).toBe('revenue');
  });
});
