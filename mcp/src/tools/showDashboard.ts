import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { RocketBi } from '../rocketbi/client.ts';
import { toChartRows } from '../rocketbi/chartRows.ts';
import { dashboardUrl } from '../rocketbi/links.ts';
import type { CatalogMetric, JsonObject, MetricTarget } from '../rocketbi/types.ts';
import { loadCatalog } from './listMetrics.ts';
import { toolResult } from './result.ts';
import { markdownTable } from './table.ts';

export const SHOW_DASHBOARD_DESCRIPTION =
  'Read a RocketBI dashboard: each chart with the numbers it shows, and for charts built on certified metrics the ' +
  "metric's direction (whether up is good) and every target with its grain and validity, so you can judge whether " +
  'the numbers are on track. Pick the target that matches the period yourself. Find the id with search_dashboards.';

export const MAX_WIDGET_ROWS = 50;
const PARALLEL_QUERIES = 4;

/** Settings the server pages; others are asked for all rows (as web-v2 does). */
const PAGED_SETTINGS = new Set([
  'table_chart_setting',
  'group_table_chart_setting',
  'raw_query_setting',
  'pivot_table_chart_setting',
  'flatten_pivot_table_chart_setting',
  'scatter_chart_setting',
  'bubble_chart_setting',
  'bell_curve_chart_setting'
]);

export interface WidgetMetric {
  name: string;
  display_name: string | null;
  direction: string | null;
  targets: MetricTarget[];
}

export interface DashboardWidget {
  id: number;
  name: string;
  chart_type: string;
  metrics: WidgetMetric[];
  headers: string[];
  rows: unknown[][];
  total_rows: number;
  truncated: boolean;
  error?: string;
}

interface DashboardJson {
  id: number;
  name: string;
  widgets?: JsonObject[] | null;
}

export async function showDashboard(client: RocketBi, webUrl: string, input: { dashboard_id: number }): Promise<CallToolResult> {
  const [dashboard, catalog] = await Promise.all([
    client.get<DashboardJson>(`/dashboards/${input.dashboard_id}`),
    loadCatalog(client)
  ]);
  const charts = (dashboard.widgets ?? []).filter(w => w['class_name'] === 'chart_v3' && isQueryable(w));
  const widgets = await mapLimited(charts, PARALLEL_QUERIES, w => readWidget(client, dashboard.id, w, catalog));
  const structured = {
    id: dashboard.id,
    name: dashboard.name,
    url: dashboardUrl(webUrl, dashboard.id, dashboard.name),
    filters_applied: 'widget_only' as const,
    widgets
  };
  return toolResult(describe(structured), structured);
}

/** Filters and controls set other charts' filters and show no data of their own. */
function isQueryable(widget: JsonObject): boolean {
  const setting = widget['setting'];
  if (!setting || typeof setting !== 'object') return false;
  const viz = (setting as JsonObject)['options'];
  const vizClass = viz && typeof viz === 'object' ? String((viz as JsonObject)['class_name'] ?? '') : '';
  const className = String((setting as JsonObject)['class_name'] ?? '');
  return !/filter|control/.test(vizClass) && !/filter|control/.test(className);
}

async function readWidget(client: RocketBi, dashboardId: number, widget: JsonObject, catalog: CatalogMetric[]): Promise<DashboardWidget> {
  const setting = widget['setting'] as JsonObject;
  const base = {
    id: Number(widget['id']),
    name: String(widget['name'] ?? ''),
    chart_type: chartType(widget),
    metrics: metricsOf(setting, catalog)
  };
  try {
    const paged = PAGED_SETTINGS.has(String(setting['class_name']));
    const response = await client.post<JsonObject>('/chart/query', {
      query_setting: { ...setting, options: {} },
      filter_requests: [],
      from: paged ? 0 : -1,
      size: paged ? MAX_WIDGET_ROWS + 1 : -1,
      use_boost: false,
      dashboard_id: dashboardId,
      chart_id: base.id,
      parameters: {}
    });
    const { headers, rows, total } = toChartRows(response);
    const kept = rows.slice(0, MAX_WIDGET_ROWS);
    const totalRows = Math.max(total, rows.length);
    return { ...base, headers, rows: kept, total_rows: totalRows, truncated: totalRows > kept.length };
  } catch (e) {
    return { ...base, headers: [], rows: [], total_rows: 0, truncated: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** The chart type web-v2 draws (`extra_data.current_chart_type`), else the viz class of the setting. */
function chartType(widget: JsonObject): string {
  const extra = widget['extra_data'];
  const current = extra && typeof extra === 'object' ? (extra as JsonObject)['current_chart_type'] : undefined;
  if (typeof current === 'string' && current) return current;
  const viz = (widget['setting'] as JsonObject)['options'];
  return viz && typeof viz === 'object' ? String((viz as JsonObject)['class_name'] ?? 'unknown') : 'unknown';
}

/** Every metric the setting references (`class_name: "metric"` nodes), described from the catalog when certified. */
export function metricsOf(setting: JsonObject, catalog: CatalogMetric[]): WidgetMetric[] {
  const found = new Map<number, string>();
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    const obj = node as JsonObject;
    if (obj['class_name'] === 'metric' && typeof obj['metric_id'] === 'number') {
      found.set(obj['metric_id'], String(obj['metric_name'] ?? ''));
    }
    Object.values(obj).forEach(visit);
  };
  visit(setting);
  return [...found].map(([id, name]) => {
    const metric = catalog.find(m => m.id === id);
    return metric
      ? { name: metric.name, display_name: metric.display_name, direction: metric.direction, targets: metric.targets }
      : { name, display_name: null, direction: null, targets: [] };
  });
}

async function mapLimited<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await run(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function describe(d: { name: string; url: string; widgets: DashboardWidget[] }): string {
  const parts = [
    `Dashboard ${d.name} (${d.url}). Each chart is read with its own settings only: the dashboard's date and filter controls are not applied.`
  ];
  for (const w of d.widgets) {
    const lines = [`## ${w.name || `widget ${w.id}`} (${w.chart_type})`];
    for (const m of w.metrics) {
      const targets = m.targets.length
        ? m.targets.map(t => `${t.value} per ${t.grain}${t.valid_from ? ` from ${t.valid_from}` : ''}${t.valid_to ? ` to ${t.valid_to}` : ''}`).join('; ')
        : 'none';
      lines.push(`metric ${m.name}: direction ${m.direction ?? 'unknown (not certified)'}; targets: ${targets}`);
    }
    if (w.error) lines.push(`error: ${w.error}`);
    else {
      lines.push(markdownTable(w.headers, w.rows));
      if (w.truncated) lines.push(`Showing ${w.rows.length} of ${w.total_rows} rows.`);
    }
    parts.push(lines.join('\n'));
  }
  if (d.widgets.length === 0) parts.push('The dashboard has no chart.');
  return parts.join('\n\n');
}
