import { describe, expect, it } from 'vitest';
import type { JsonObject } from '@/core/json/json';
import { filterText } from './metricFilterText.utils';

const equal = (name: string, value: string): JsonObject => ({
  class_name: 'equal',
  field: { class_name: 'table_field', db_name: 'sales', tbl_name: 'orders', field_name: name, field_type: 'string' },
  value
});
const and = (...conditions: JsonObject[]): JsonObject => ({ class_name: 'and', conditions });
const or = (...conditions: JsonObject[]): JsonObject => ({ class_name: 'or', conditions });

const ORDERS = { dbName: 'sales', name: 'orders', columns: [{ name: 'status', displayName: 'Order status', type: 'string' }] };

describe('filterText', () => {
  it('is empty without filters', () => {
    expect(filterText([], ORDERS)).toBe('');
  });

  it('names columns as the table does, and as they are called when it does not know them', () => {
    expect(filterText([equal('status', 'paid')], ORDERS)).toMatch(/^Order status .* paid$/);
    expect(filterText([equal('status', 'paid')], { ...ORDERS, columns: [] })).toMatch(/^status .* paid$/);
  });

  it('joins the filters with "and": all of them have to hold', () => {
    expect(filterText([equal('city', 'Hue'), equal('kind', 'web')], ORDERS)).toMatch(/^city .* Hue and kind .* web$/);
  });

  it('reads a lone "or" as it is', () => {
    expect(filterText([or(and(equal('city', 'Hue'), equal('kind', 'web')), equal('city', 'Hanoi'))], ORDERS)).toMatch(
      /^city .* Hue and kind .* web or city .* Hanoi$/
    );
  });

  it('keeps an "or" beside other filters apart, with all its conditions', () => {
    expect(filterText([or(equal('city', 'Hue'), equal('city', 'Hanoi')), equal('kind', 'web')], ORDERS)).toMatch(
      /^\(city .* Hue or city .* Hanoi\) and kind .* web$/
    );
  });

  it('counts a condition it has no words for', () => {
    expect(filterText([equal('kind', 'web'), { class_name: 'unheard_of' }], ORDERS)).toMatch(/^kind .* web and 1 other condition$/);
  });
});
