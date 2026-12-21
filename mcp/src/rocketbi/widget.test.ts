import { describe, expect, it } from 'vitest';
import { bottomPosition, buildChartWidget } from './widget.ts';

describe('bottomPosition', () => {
  it('goes below the lowest widget, at the left', () => {
    expect(bottomPosition([{ row: 0, height: 6 }, { row: 2, height: 10 }], 'line')).toMatchObject({ row: 12, column: 0, width: 16, height: 10 });
  });

  it('starts at the top of an empty dashboard; numbers are smaller', () => {
    expect(bottomPosition([], 'number')).toMatchObject({ row: 0, column: 0, width: 16, height: 8 });
  });
});

describe('buildChartWidget', () => {
  it('builds a new chart named by its title, opened as the chart type web-v2 knows', () => {
    const setting = { class_name: 'series_chart_setting', options: { class_name: 'highcharts_series_chart_setting', options: { chart: { type: 'column' } } } };
    const widget = buildChartWidget('Doanh thu tháng 11', setting, 'column');

    expect(widget).toMatchObject({ class_name: 'chart_v3', id: -1, name: 'Doanh thu tháng 11', extra_data: { current_chart_type: 'column' } });
    expect(widget['setting']).toEqual({
      class_name: 'series_chart_setting',
      options: { class_name: 'highcharts_series_chart_setting', options: { chart: { type: 'column' }, title: { text: 'Doanh thu tháng 11' } } }
    });
    expect(buildChartWidget('t', setting, 'table')['extra_data']).toEqual({ current_chart_type: 'flatten_table' });
    expect(buildChartWidget('t', setting, 'number')['extra_data']).toEqual({ current_chart_type: 'kpi' });
  });
});
