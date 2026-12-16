import { describe, expect, it } from 'vitest';
import { aMetric, definitionJson } from '../testing';
import { componentOptions, componentProblem, ratioWarningTexts } from './ratioComponents.utils';

const revenue = aMetric({ id: 1, name: 'revenue', display_name: 'Revenue' });
const orders = aMetric({ id: 2, name: 'orders', display_name: 'Orders', status: 'draft' });
const broken = aMetric({ id: 3, name: 'cost', display_name: 'Cost', status: 'broken', broken_reason: "column 'cost' not found" });
const ALL = [revenue, orders, broken];

describe('componentOptions', () => {
  it('offers simple metrics that work, with their codes, except the metric itself', () => {
    expect(componentOptions(ALL, { selfId: 2 })).toEqual([{ value: 1, label: 'Revenue (revenue)' }]);
    expect(componentOptions(ALL, {}).map(option => option.value)).toEqual([1, 2]);
  });

  it('names a picked one that is broken', () => {
    expect(componentOptions(ALL, { pickedId: 3 }).at(-1)).toEqual({ value: 3, label: 'Cost (cost)' });
  });

  it('never shows a bare id', () => {
    expect(componentOptions(ALL, { pickedId: 9 }).at(-1)).toEqual({ value: 9, label: 'Metric #9' });
    expect(componentOptions(undefined, { pickedId: 9 })).toEqual([{ value: 9, label: 'Metric #9' }]);
  });

  it('does not repeat a picked one', () => {
    expect(componentOptions(ALL, { pickedId: 1 })).toHaveLength(2);
  });
});

describe('componentProblem', () => {
  it.each([
    [3, "This metric is broken: column 'cost' not found"],
    [9, 'This metric was deleted or is no longer a simple metric'],
    [1, undefined],
    [null, undefined]
  ])('of %j is %j', (id, problem) => {
    expect(componentProblem(ALL, id)).toBe(problem);
  });

  it('waits for the metrics', () => {
    expect(componentProblem(undefined, 9)).toBeUndefined();
  });
});

describe('ratioWarningTexts', () => {
  const otherTable = aMetric({ id: 4, definition: definitionJson({ tbl_name: 'visits' }) });
  const timeless = aMetric({ id: 5, definition: definitionJson({ time_field: undefined }) });
  const metrics = [...ALL, otherTable, timeless];

  it('says nothing about two metrics of one table', () => {
    expect(ratioWarningTexts(metrics, 1, 2)).toEqual([]);
    expect(ratioWarningTexts(metrics, 1, null)).toEqual([]);
    expect(ratioWarningTexts(undefined, 1, 2)).toEqual([]);
  });

  it('warns about two tables', () => {
    expect(ratioWarningTexts(metrics, 1, 4)).toEqual(['Works in the catalog and chatbot, but cannot be used in widgets yet']);
  });

  it('warns about a part without a time field', () => {
    expect(ratioWarningTexts(metrics, 1, 5)).toEqual(['No per-period values: a component has no time field']);
  });
});
