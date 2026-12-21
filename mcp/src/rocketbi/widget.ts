import type { JsonObject } from './types.ts';

/** A widget's place on the dashboard grid (48 columns), in grid cells. */
export interface Position {
  row: number;
  column: number;
  width: number;
  height: number;
  z_index: number;
}

/** `extra_data.current_chart_type` web-v2 opens each tool chart type with (`core/chart-builder/chartType.ts`). */
const CURRENT_CHART_TYPE: Record<string, string> = {
  table: 'flatten_table',
  number: 'kpi',
  line: 'line',
  column: 'column'
};

/** Default sizes of web-v2 (`chartSizeOf`): numbers 16×8, other charts 16×10. */
function sizeOf(chartType: string): [number, number] {
  return chartType === 'number' ? [16, 8] : [16, 10];
}

const record = (v: unknown): JsonObject => (v && typeof v === 'object' && !Array.isArray(v) ? (v as JsonObject) : {});

/**
 * A new chart widget as web-v2 saves one (`chartWidgetJson`): named by its title, which is also the title its
 * display options show.
 */
export function buildChartWidget(title: string, setting: JsonObject, chartType: string): JsonObject {
  const viz = record(setting['options']);
  const display = record(viz['options']);
  return {
    class_name: 'chart_v3',
    id: -1,
    name: title,
    description: '',
    background_color: '#0000001A',
    text_color: '#fff',
    extra_data: { current_chart_type: CURRENT_CHART_TYPE[chartType] ?? chartType },
    setting: { ...setting, options: { ...viz, options: { ...display, title: { text: title } } } }
  };
}

/** Below every widget of the dashboard, at the left: nothing already there moves. */
export function bottomPosition(existing: readonly { row: number; height: number }[], chartType: string): Position {
  const row = existing.reduce((max, p) => Math.max(max, p.row + p.height), 0);
  const [width, height] = sizeOf(chartType);
  return { row, column: 0, width, height, z_index: 1 };
}
