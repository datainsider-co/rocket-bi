import type Highcharts from 'highcharts';
import { cloneDeep, merge } from 'lodash-es';
import type { SeriesItem, SeriesOneResponse } from '@/core/query/VisualizationResponse';
import { vizKey, type VizOptions } from '@/core/query/vizOptions';
import { createNumberFormat } from '../numberFormat';
import { BASE_CONFIG, HTML_LABEL_FONT_SIZE, axisLabel, chartColors, isInsideCondition, labelFontSize, titleText, type MinMaxCondition } from '../highchartsBase';

/** v1 `SeriesChartOption.DEFAULT_SETTING`. */
export const SERIES_DEFAULTS = {
  chart: { zoomType: 'x' },
  yAxis: [
    { tickLength: 0, opposite: false, tickAmount: undefined },
    { tickLength: 0, opposite: true, tickAmount: undefined, title: { text: '' } }
  ],
  xAxis: { lineWidth: 0.5, lineColor: 'var(--grid-line-color)' },
  plotOptions: {
    series: {
      borderWidth: 0,
      borderColor: 'black',
      dataLabels: {
        borderWidth: 0,
        textOutline: '0px contrast',
        useHTML: true,
        style: { border: '0px', borderColor: 'none', textShadow: false }
      },
      label: { enabled: false }
    }
  }
};

/** v1 `ChartUtils.isTimeStampType`: x axis functions that return epoch values, drawn on a datetime axis. */
const TIMESTAMP_FUNCTIONS = new Set(['datetime_to_seconds', 'datetime_to_millis', 'datetime_to_nanos']);

export function isTimestampFunction(scalarFunctionClassName: string | undefined): boolean {
  return TIMESTAMP_FUNCTIONS.has((scalarFunctionClassName ?? '').toLowerCase());
}

type AxisOptions = Record<string, unknown> & { condition?: MinMaxCondition };

export interface SeriesOptionsInput {
  options: VizOptions;
  response: SeriesOneResponse;
  themeColors: readonly string[];
  /** The x axis groups by a timestamp function (`datetime_to_millis`, ...). */
  timestampXAxis: boolean;
  /** A click on a point, with its x value and where the click was on screen (v1 opened its point menu). */
  onPointClick?: (value: string, position: { x: number; y: number }) => void;
}

/** v1 `SeriesChartOption.toSeriesOptions`: dual axis, `stacking: 'none'` and percent stacking fixes. */
function normalize(stored: VizOptions): VizOptions {
  const options = cloneDeep(stored);
  const yAxis = (Array.isArray(options.yAxis) ? options.yAxis : []) as AxisOptions[];
  const dualAxis = options['dualAxis'];
  if (dualAxis !== undefined && dualAxis !== -1 && yAxis.length < 2 && yAxis[0]) {
    const { title: _title, ...axis } = cloneDeep(yAxis[0]);
    yAxis[1] = { ...axis, opposite: true, id: 'dual-axis' };
    options.yAxis = yAxis as Highcharts.YAxisOptions[];
  }
  const series = options.plotOptions?.series as (Record<string, unknown> & { stacking?: unknown }) | undefined;
  if (series?.stacking === 'none') series.stacking = undefined;
  else if (series?.stacking === 'percent') series['threshold'] = 0;
  return options;
}

function axisRange(axis: AxisOptions | undefined) {
  const condition = axis?.condition;
  if (!condition?.enabled) return { min: undefined, max: undefined };
  return {
    min: condition.min?.enabled ? condition.min.value : undefined,
    max: condition.max?.enabled ? condition.max.value : undefined
  };
}

/** A series' values; on a datetime x axis, paired with the response's timestamps. */
export function seriesData(item: SeriesItem, response: SeriesOneResponse, timestampXAxis: boolean): (number | null)[] | [number, number | null][] {
  return timestampXAxis ? item.data.map((value, index) => [Number(response.xAxis[index]), value]) : [...item.data];
}

/** Each series' own options (Display tab), keyed by `vizKey(name)`. */
export function perSeriesOptionsOf(options: VizOptions): Record<string, { readonly type?: string }> {
  return ((options.plotOptions?.series as Record<string, unknown> | undefined)?.['response'] ?? {}) as Record<string, { readonly type?: string }>;
}

function seriesList(options: VizOptions, response: SeriesOneResponse, timestampXAxis: boolean): Highcharts.SeriesOptionsType[] {
  const defaultType = options.chart?.type ?? 'line';
  const perSeries = perSeriesOptionsOf(options);
  return response.series.map(item => {
    const key = vizKey(item.name);
    const own = perSeries[key];
    const type = own?.type ?? options.typesByLabel?.[key] ?? defaultType;
    const data = seriesData(item, response, timestampXAxis);
    return {
      name: item.name,
      data,
      ...(item.yAxis !== undefined && { yAxis: item.yAxis }),
      ...own,
      type,
      // v1: the server's per-series `stack` split one stack into one per legend value.
      stack: undefined,
      // A line through one point draws nothing.
      ...(type === 'line' && item.data.length === 1 && { marker: { enabled: true } })
    } as Highcharts.SeriesOptionsType;
  });
}

type DataLabels = { displayUnit?: string; condition?: MinMaxCondition; style?: { color?: string; fontSize?: string } };

function dataLabelsOf(options: VizOptions): DataLabels {
  return ((options.plotOptions?.series as Record<string, unknown> | undefined)?.['dataLabels'] ?? {}) as DataLabels;
}

/** How the chart writes its numbers in labels, axes and tooltips: the data labels' display unit, the chart's precision. */
export function seriesNumberFormat(options: VizOptions): (value: number) => string {
  return createNumberFormat({
    displayUnit: dataLabelsOf(options).displayUnit,
    precision: options.precision,
    decimalPoint: options.decimalPoint,
    thousandSep: options.thousandSep
  });
}

/** Column, bar, line and area charts (v1 `SeriesChart.vue`): stored viz options + the response → Highcharts options. */
export function buildSeriesChartOptions({ options: stored, response, themeColors, timestampXAxis, onPointClick }: SeriesOptionsInput): Highcharts.Options {
  const options = normalize(stored);
  const dataLabels = dataLabelsOf(options);
  const format = seriesNumberFormat(options);
  const yAxis = (Array.isArray(options.yAxis) ? options.yAxis : []) as AxisOptions[];
  const xAxis = (Array.isArray(options.xAxis) ? options.xAxis : [options.xAxis ?? {}]) as AxisOptions[];
  const tooltipStyle = (options.tooltip?.style ?? {}) as { color?: string; fontFamily?: string };
  const labelColor = dataLabels.style?.color ?? '#fff';

  const manual: Highcharts.Options = {
    chart: { type: options.chart?.type ?? 'line' },
    colors: chartColors(options, themeColors),
    title: { text: titleText(stored.title) ?? '' },
    subtitle: { text: titleText(stored.subtitle) ?? '', useHTML: true },
    xAxis: timestampXAxis
      ? { type: 'datetime', dateTimeLabelFormats: { day: '%Y-%m-%d' } }
      : [
          {
            type: 'category',
            categories: [...response.xAxis],
            labels: {
              // v1: HTML labels, so they take the page's font size and keep their full text when rotated.
              useHTML: true,
              // Highcharts 11 never skipped an HTML category label; 13 shows every other one when they get tight.
              step: 1,
              style: { fontSize: labelFontSize((xAxis[0]?.['labels'] as { style?: unknown } | undefined)?.style, HTML_LABEL_FONT_SIZE.axis) },
              formatter(this: Highcharts.AxisLabelsFormatterContextObject) {
                return axisLabel(String(this.value), xAxis[0]);
              }
            }
          }
        ],
    yAxis: [0, 1].map(index => ({
      ...axisRange(yAxis[index]),
      labels: {
        formatter(this: Highcharts.AxisLabelsFormatterContextObject) {
          return axisLabel(format(Number(this.value)), yAxis[index]);
        }
      }
    })),
    plotOptions: {
      series: {
        cursor: 'pointer',
        point: {
          events: {
            click(this: Highcharts.Point, event: Highcharts.PointClickEventObject) {
              const { clientX, clientY } = event as unknown as MouseEvent;
              onPointClick?.(String(this.category ?? this.x), { x: clientX, y: clientY });
            }
          }
        },
        dataLabels: {
          useHTML: true,
          style: { fontSize: labelFontSize(dataLabels.style, HTML_LABEL_FONT_SIZE.dataLabel) },
          formatter(this: Highcharts.Point) {
            const y = this.y ?? 0;
            return isInsideCondition(y, dataLabels.condition) ? `<div style="color: ${labelColor}">${format(y)}</div>` : '';
          }
        }
      }
    },
    tooltip: {
      useHTML: true,
      split: false,
      shared: false,
      outside: true,
      formatter(this: Highcharts.Point) {
        const x = timestampXAxis ? formatDateTime(Number(this.x)) : (this.category ?? this.x);
        return `<div style="text-align: left; color: ${tooltipStyle.color ?? 'var(--text-color)'}; font-family: ${tooltipStyle.fontFamily ?? 'var(--widget-secondary-font-family, Roboto)'}">
            <span>${String(x)}</span><br/>
            <span style="color:${String(this.color)}; padding-right: 5px;">●</span>${this.series.name}: <b>${format(this.y ?? 0)}</b>
          </div>`;
      }
    },
    series: seriesList(options, response, timestampXAxis)
  };

  return merge({}, BASE_CONFIG, SERIES_DEFAULTS, options, manual) as Highcharts.Options;
}

/** v1 `DateTimeUtils.formatAsDDMMYYYYHms`. */
export function formatDateTime(epochMillis: number): string {
  const date = new Date(epochMillis);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
