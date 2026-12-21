import { describe, expect, it } from 'vitest';
import type Highcharts from 'highcharts';
import { previewChartOptions, seriesDescription } from './previewChart.utils';

const COLORS = { column: '#597fff', text: '#4f4f4f', axis: '#f0f0f0', surface: '#ffffff' };
const MONTHS = [
  { label: 'Sep 2026', value: 10 },
  { label: 'Oct 2026', value: null },
  { label: 'Nov 2026', value: 0 }
];

describe('previewChartOptions', () => {
  const options = previewChartOptions(MONTHS, 'currency:USD', COLORS);

  it('draws one column per month and a gap where there is no value', () => {
    expect(options.xAxis).toMatchObject({ categories: ['Sep 2026', 'Oct 2026', 'Nov 2026'] });
    expect(options.series).toEqual([expect.objectContaining({ type: 'column', data: [10, null, 0] })]);
    expect(options.legend).toEqual({ enabled: false });
  });

  it('writes the axis and the tooltip in the format', () => {
    const { labels } = options.yAxis as Highcharts.YAxisOptions;
    const axisLabel = labels?.formatter as unknown as (this: { value: number }) => string;
    const tooltip = options.tooltip?.formatter as unknown as (this: { category: string; y: number }) => string;

    expect(axisLabel.call({ value: 5 })).toBe('$5.00');
    expect(tooltip.call({ category: 'Sep 2026', y: 10 })).toBe('Sep 2026: <b>$10.00</b>');
  });

  it('takes its colors from the theme', () => {
    const { column, text, axis, surface } = COLORS;

    expect(options.series).toEqual([expect.objectContaining({ color: column })]);
    expect(options.yAxis).toMatchObject({ gridLineColor: axis, labels: { style: { color: text } } });
    expect(options.tooltip).toMatchObject({ backgroundColor: surface, style: { color: text } });
  });
});

describe('seriesDescription', () => {
  it('reads every month in the format', () => {
    expect(seriesDescription(MONTHS, 'percent')).toBe('Value by month: Sep 2026 1,000%, Oct 2026 no value, Nov 2026 0%');
  });
});
