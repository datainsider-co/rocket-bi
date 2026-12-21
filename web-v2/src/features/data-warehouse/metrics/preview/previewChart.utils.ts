import type Highcharts from 'highcharts';
import { formatMetricValue } from '../metrics.utils';
import type { PreviewMonth } from './metricPreview.utils';

export interface PreviewChartColors {
  column: string;
  text: string;
  /** Grid and axis lines. */
  axis: string;
  /** Behind the tooltip. */
  surface: string;
}

/**
 * One column per month, without one where there is no value. Every color is given: Highcharts' own follow the system's
 * dark mode, not the app's. A 0 gets a sliver, to tell it from a missing month.
 */
export function previewChartOptions(months: readonly PreviewMonth[], format: string | undefined, colors: PreviewChartColors): Highcharts.Options {
  const textStyle = { color: colors.text, fontSize: '12px' };
  return {
    chart: { type: 'column', backgroundColor: 'transparent', spacing: [8, 0, 0, 0], style: { fontFamily: 'inherit' } },
    title: { text: undefined },
    legend: { enabled: false },
    accessibility: { enabled: false },
    xAxis: { categories: months.map(month => month.label), lineColor: colors.axis, tickLength: 0, labels: { style: textStyle, autoRotation: undefined } },
    yAxis: {
      title: { text: undefined },
      gridLineColor: colors.axis,
      tickAmount: 3,
      labels: {
        style: textStyle,
        formatter() {
          return formatMetricValue(Number(this.value), format);
        }
      }
    },
    tooltip: {
      backgroundColor: colors.surface,
      borderColor: colors.axis,
      style: textStyle,
      formatter() {
        return `${this.category}: <b>${formatMetricValue(this.y, format)}</b>`;
      }
    },
    plotOptions: { column: { maxPointWidth: 24, borderWidth: 0, borderRadius: 4, minPointLength: 2 } },
    series: [{ type: 'column', name: 'Value', color: colors.column, data: months.map(month => month.value) }]
  };
}

/** The chart in words, for those who can't see it. */
export function seriesDescription(months: readonly PreviewMonth[], format?: string): string {
  const values = months.map(({ label, value }) => `${label} ${value === null ? 'no value' : formatMetricValue(value, format)}`);
  return `Value by month: ${values.join(', ')}`;
}
