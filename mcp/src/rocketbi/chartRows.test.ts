import { describe, expect, it } from 'vitest';
import { toChartRows } from './chartRows.ts';

describe('toChartRows', () => {
  it('reads the leaf headers of a json table', () => {
    const rows = toChartRows({
      class_name: 'json_table_response',
      headers: [{ key: 'a', label: 'Region' }, { key: 'g', label: 'Group', children: [{ key: 'b', label: 'Revenue' }] }],
      records: [{ a: 'north', b: 1 }],
      total: 1
    });
    expect(rows).toEqual({ headers: ['Region', 'Revenue'], rows: [['north', 1]], total: 1 });
  });

  it('turns series into one row per x value', () => {
    const rows = toChartRows({ class_name: 'series_one_response', x_axis: ['Jan', 'Feb'], series: [{ name: 'revenue', data: [1, 2] }] });
    expect(rows).toEqual({ headers: ['x', 'revenue'], rows: [['Jan', 1], ['Feb', 2]], total: 2 });
  });

  it('reads a number as one row', () => {
    const rows = toChartRows({ class_name: 'series_one_response', series: [{ name: 'orders', data: [42] }] });
    expect(rows).toEqual({ headers: ['orders'], rows: [[42]], total: 1 });
  });

  it('turns the points of one series into rows, and of several series into rows with the series', () => {
    expect(toChartRows({ class_name: 'series_two_response', series: [{ name: 'units', data: [['Online', 5], ['Offline', 7]] }] })).toEqual({
      headers: ['x', 'units'],
      rows: [['Online', 5], ['Offline', 7]],
      total: 2
    });
    expect(toChartRows({ class_name: 'series_two_response', series: [{ name: 'a', data: [['x', 1]] }, { name: 'b', data: [['y', 2]] }] }).rows).toEqual([
      ['a', 'x', 1],
      ['b', 'y', 2]
    ]);
  });

  it('refuses responses it cannot read', () => {
    expect(() => toChartRows({ class_name: 'tree_map_response' })).toThrow(/tree_map_response/);
  });
});
