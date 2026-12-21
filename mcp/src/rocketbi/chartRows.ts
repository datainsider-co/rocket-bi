import type { JsonObject } from './types.ts';

/** A `/chart/query` response as a plain table. */
export interface ChartRows {
  headers: string[];
  rows: unknown[][];
  /** rows the chart has; may exceed rows.length when the server paged them */
  total: number;
}

const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const array = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/**
 * Turns the responses of tables, series (line, column, ...), points (pie, ...) and numbers into rows; other chart responses become an
 * error the caller reports for that widget.
 */
export function toChartRows(response: JsonObject): ChartRows {
  switch (response['class_name']) {
    case 'json_table_response':
      return fromJsonTable(response);
    case 'table_chart_response_old':
    case 'viz_table_response': {
      const rows = array(response['records']).map(array);
      return { headers: array(response['headers']).map(String), rows, total: rows.length };
    }
    case 'series_one_response':
      return fromSeries(response);
    case 'series_two_response':
      return fromPoints(response);
    default:
      throw new Error(`this chart type (${String(response['class_name'])}) cannot be read as rows yet`);
  }
}

interface Header {
  key: string;
  label: string;
}

/** Leaf headers of a json table, keyed by the record field they read. */
function leafHeaders(nodes: unknown[]): Header[] {
  return nodes.filter(isObject).flatMap(h => {
    const children = array(h['children']);
    return children.length ? leafHeaders(children) : [{ key: String(h['key'] ?? ''), label: String(h['label'] ?? '') }];
  });
}

function fromJsonTable(response: JsonObject): ChartRows {
  const headers = leafHeaders(array(response['headers']));
  const rows = array(response['records']).filter(isObject).map(r => headers.map(h => r[h.key] ?? null));
  const total = typeof response['total'] === 'number' ? response['total'] : rows.length;
  return { headers: headers.map(h => h.label), rows, total };
}

/** One row per x value, one column per series; without x axis (a number chart), one row. */
function fromSeries(response: JsonObject): ChartRows {
  const series = array(response['series']).filter(isObject);
  const names = series.map(s => String(s['name'] ?? ''));
  const data = series.map(s => array(s['data']));
  const xAxis = response['x_axis'];
  if (!Array.isArray(xAxis)) {
    return { headers: names, rows: [data.map(d => d[0] ?? null)], total: 1 };
  }
  const rows = xAxis.map((x, i) => [x, ...data.map(d => d[i] ?? null)]);
  return { headers: ['x', ...names], rows, total: rows.length };
}

/** Series of [x, y] points (pie, donut, ...): one row per point; a series column when there are several series. */
function fromPoints(response: JsonObject): ChartRows {
  const series = array(response['series']).filter(isObject);
  const points = (s: JsonObject) => array(s['data']).map(array);
  if (series.length === 1 && series[0]) {
    const rows = points(series[0]).map(p => [p[0] ?? null, p[1] ?? null]);
    return { headers: ['x', String(series[0]['name'] ?? 'value')], rows, total: rows.length };
  }
  const rows = series.flatMap(s => points(s).map(p => [String(s['name'] ?? ''), p[0] ?? null, p[1] ?? null]));
  return { headers: ['series', 'x', 'y'], rows, total: rows.length };
}
