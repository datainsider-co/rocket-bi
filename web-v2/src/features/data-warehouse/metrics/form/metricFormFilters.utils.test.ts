import { describe, expect, it } from 'vitest';
import type { JsonObject } from '@/core/json/json';
import { filterGroupsOfMetric, metricFiltersOf } from '../metricFilters.utils';
import { editLossMessage, filterProblem, METRIC_FILTER_CONDITIONS, sameFilters } from './metricFormFilters.utils';

const field = (name: string, type = 'string') => ({ class_name: 'table_field', db_name: 'sales', tbl_name: 'orders', field_name: name, field_type: type });
const equal = (value: string, name = 'status'): JsonObject => ({ class_name: 'equal', field: field(name), value });
const and = (...conditions: JsonObject[]): JsonObject => ({ class_name: 'and', conditions });
const or = (...conditions: JsonObject[]): JsonObject => ({ class_name: 'or', conditions });
const [A, B, C] = [equal('a'), equal('b'), equal('c')];
const TABLE = { dbName: 'sales', name: 'orders', columns: [{ name: 'status', displayName: 'Status', type: 'string' }] };

describe('METRIC_FILTER_CONDITIONS', () => {
  it('offers what the server runs in a metric, nothing else', () => {
    expect(METRIC_FILTER_CONDITIONS).toEqual(
      expect.arrayContaining(['in', 'not in', 'equal', 'not equal', 'is null', 'is not null', 'greater than', 'between', 'earlier than', 'later than'])
    );
    expect(METRIC_FILTER_CONDITIONS).not.toEqual(expect.arrayContaining(['like']));
    for (const name of ['like', 'matches regex', 'is empty', 'between and including', 'last N days', 'current month']) {
      expect(METRIC_FILTER_CONDITIONS).not.toContain(name);
    }
  });
});

describe('sameFilters', () => {
  it.each<[JsonObject[]]>([[[]], [[A]], [[A, B]], [[or(A, B)]], [[A, or(B, C)]], [[or(and(A, B), C)]], [[or()]], [[and()]]])(
    'is true after a round trip through the editor (%#)',
    filters => {
      expect(sameFilters(filters, metricFiltersOf(filterGroupsOfMetric(filters)))).toBe(true);
    }
  );

  it('does not mind the order of conditions and listed values', () => {
    const listed = (values: string[]) => [{ class_name: 'in', field: field('status'), possible_values: values }];

    expect(sameFilters([A, B], [B, A])).toBe(true);
    expect(sameFilters(listed(['x', 'y']), listed(['y', 'x']))).toBe(true);
  });

  it("does not mind the server's defaults, numbers as text and the field's type", () => {
    const stored = { class_name: 'greater_than', value: 5, scalar_function: null, field: { ...field('qty', 'Int32'), tbl_alias_name: null } };
    const edited = { class_name: 'greater_than', field: field('qty', 'int32'), value: '5' };

    expect(sameFilters([stored], [edited])).toBe(true);
    expect(sameFilters([{ ...edited, is_include_null: false }], [edited])).toBe(true);
  });

  it.each<[string, JsonObject[], JsonObject[]]>([
    ['a value', [A], [B]],
    ['a column', [A], [equal('a', 'city')]],
    ['and for or', [A, B], [or(A, B)]],
    ['a filter less', [A, B], [A]],
    ['none', [A], []],
    ['an empty group', [or()], []],
    ['nulls included', [{ ...A, is_include_null: true }], [A]]
  ])('is false for a change of %s', (_case, before, after) => {
    expect(sameFilters(before, after)).toBe(false);
  });
});

describe('filterProblem', () => {
  it('accepts finished conditions the server runs', () => {
    expect(filterProblem([and(A, B)], 2)).toBeUndefined();
  });

  it('asks for the values of unfinished conditions, which would be left out', () => {
    expect(filterProblem([and(A)], 2)).toMatch(/value/);
  });

  it('names the conditions the server refuses', () => {
    expect(filterProblem([and({ class_name: 'like', field: field('status'), value: 'x' })], 1)).toBe("Metric filters can't use: like");
  });
});

describe('editLossMessage', () => {
  it('is quiet when the editor holds everything', () => {
    expect(editLossMessage([], TABLE)).toBeUndefined();
    expect(editLossMessage([A, B], TABLE)).toBeUndefined();
  });

  it('counts what the editor cannot show and Apply would drop', () => {
    expect(editLossMessage([A, or(B, C)], TABLE)).toMatch(/^1 condition can't be edited here\. Apply removes it/);
    expect(editLossMessage([or(A, B), or(B, C)], TABLE)).toMatch(/^2 conditions can't be edited here\. Apply removes them/);
  });

  it('warns about values the editor would change', () => {
    const blank = { class_name: 'in', field: field('status'), possible_values: ['', 'a'] };

    expect(editLossMessage([blank], TABLE)).toMatch(/blank/);
  });
});
