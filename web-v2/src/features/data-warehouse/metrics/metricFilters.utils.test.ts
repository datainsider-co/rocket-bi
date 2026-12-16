import { describe, expect, it } from 'vitest';
import type { JsonObject } from '@/core/json/json';
import {
  filterCount,
  filterGroupsOfMetric,
  metricFiltersOf,
  UNSUPPORTED_COLUMN,
  unsupportedFilterClasses,
  unsupportedFilterMessage
} from './metricFilters.utils';

const STATUS = { class_name: 'table_field', db_name: 'sales', tbl_name: 'orders', field_name: 'status', field_type: 'String' };
const condition = (className: string, rest: JsonObject = {}): JsonObject => ({ class_name: className, field: STATUS, ...rest });
const and = (...conditions: JsonObject[]): JsonObject => ({ class_name: 'and', conditions });
const or = (...conditions: JsonObject[]): JsonObject => ({ class_name: 'or', conditions });

const A = condition('equal', { value: 'a' });
const B = condition('not_equal', { value: 'b' });
const C = condition('in', { possible_values: ['c'], is_include_null: false });

describe('filterGroupsOfMetric', () => {
  it.each<[string, JsonObject[], JsonObject[]]>([
    ['no filter: no group', [], []],
    ['a lone condition: one group', [A], [and(A)]],
    ['several filters all hold, so they are one group', [A, B], [and(A, B)]],
    ['a lone `and` is that group, not wrapped twice', [and(A, B)], [and(A, B)]],
    ['a lone `or`: its conditions are the or-ed groups', [or(and(A, B), and(C))], [and(A, B), and(C)]],
    ['a lone `or` of bare conditions', [or(A, B)], [A, B]],
    ['an `or` next to another filter stays inside the group', [A, or(B, C)], [and(A, or(B, C))]],
    ['an `and` next to another filter stays inside the group', [and(A, B), C], [and(and(A, B), C)]],
    ['an empty `or` is kept, not read as no filter', [or()], [and(or())]],
    ['an unreadable `or` is kept whole', [{ class_name: 'or', conditions: [A, 'x'] }], [and({ class_name: 'or', conditions: [A, 'x'] })]]
  ])('%s', (_case, filters, groups) => {
    expect(filterGroupsOfMetric(filters)).toEqual(groups);
  });
});

describe('metricFiltersOf', () => {
  it('needs no filter without groups', () => {
    expect(metricFiltersOf([])).toEqual([]);
  });

  it('keeps one group as the only filter', () => {
    expect(metricFiltersOf([and(A, B)])).toEqual([and(A, B)]);
  });

  it('puts several groups in one `or`: separate filters would all have to hold', () => {
    expect(metricFiltersOf([and(A), and(B, C)])).toEqual([or(and(A), and(B, C))]);
  });

  it.each([[[]], [[and(A, B)]], [[and(A), and(B, C)]]])('gives groups %# back after a round trip', groups => {
    expect(filterGroupsOfMetric(metricFiltersOf(groups))).toEqual(groups);
  });

  it('keeps several filters joined by `and` after a round trip', () => {
    expect(metricFiltersOf(filterGroupsOfMetric([A, or(B, C)]))).toEqual([and(A, or(B, C))]);
  });

  it('does not change its input', () => {
    const groups = [and(A), and(B)];
    metricFiltersOf(groups);
    expect(groups).toEqual([and(A), and(B)]);
  });
});

describe('filterCount', () => {
  it.each<[JsonObject[], number]>([
    [[], 0],
    [[A], 1],
    [[A, B], 2],
    [[and(A, B)], 2],
    [[or(and(A, B), and(C))], 3],
    [[and()], 0]
  ])('counts the conditions inside groups (%#)', (filters, count) => {
    expect(filterCount(filters)).toBe(count);
  });
});

describe('unsupportedFilterClasses', () => {
  it('accepts every condition the server renders for a metric', () => {
    const supported = [
      'equal',
      'not_equal',
      'greater_than',
      'greater_than_or_equal',
      'less_than',
      'less_than_or_equal',
      'in',
      'not_in',
      'null',
      'not_null',
      'between'
    ];
    expect(unsupportedFilterClasses([or(and(...supported.map(name => condition(name))))])).toEqual([]);
  });

  it('lists each unsupported class once, also inside groups', () => {
    const filters = [A, or(and(condition('like'), B), condition('last_n_day', { n_day: 7 })), condition('like')];
    expect(unsupportedFilterClasses(filters)).toEqual(['like', 'last_n_day']);
  });

  it.each<[string, JsonObject]>([
    ['a calculated column', { class_name: 'equal', field: { ...STATUS, class_name: 'calculated_field' }, value: 'a' }],
    ['an expression column', { class_name: 'equal', field: { ...STATUS, class_name: 'expression_field' }, value: 'a' }],
    ['no field', { class_name: 'equal', value: 'a' }],
    ['a nested column', { ...A, scalar_function: { class_name: 'get_array_element', index: 1 } }],
    ['a function under a camelCase key', { ...A, scalarFunction: { class_name: 'to_year' } }]
  ])('marks a condition on %s', (_case, filter) => {
    expect(unsupportedFilterClasses([and(filter)])).toEqual([UNSUPPORTED_COLUMN]);
  });

  it('accepts a function that is null', () => {
    expect(unsupportedFilterClasses([{ ...A, scalar_function: null }])).toEqual([]);
  });

  it('reports both an unsupported class and its column', () => {
    const filter = condition('like', { scalar_function: { class_name: 'get_array_element', index: 1 } });
    expect(unsupportedFilterClasses([filter])).toEqual(['like', UNSUPPORTED_COLUMN]);
  });

  it('reports a class without a field by its class only', () => {
    expect(unsupportedFilterClasses([{ class_name: 'always_true' }])).toEqual(['always_true']);
  });

  it('reports a condition without a class', () => {
    expect(unsupportedFilterClasses([{}])).toEqual(['unknown']);
  });
});

describe('unsupportedFilterMessage', () => {
  it('says nothing when every filter is supported', () => {
    expect(unsupportedFilterMessage([])).toBeUndefined();
  });

  it('names conditions as the editor does', () => {
    expect(unsupportedFilterMessage(['match_regex', 'last_n_day', 'between_and_including'])).toBe(
      "Metric filters can't use: matches regex, last N days, between and including"
    );
  });

  it('explains the column marker', () => {
    expect(unsupportedFilterMessage(['like', UNSUPPORTED_COLUMN])).toBe("Metric filters can't use: like, calculated or nested columns");
  });

  it('spells out a class the editor does not have', () => {
    expect(unsupportedFilterMessage(['equal_field'])).toBe("Metric filters can't use: equal field");
  });
});
