import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { RocketBi } from '../rocketbi/client.ts';
import { FILTER_OPS, tableField, toCondition, type ToolFilter } from '../rocketbi/conditions.ts';
import { tableName, type CatalogMetric, type JsonObject, type SemanticQueryResponse } from '../rocketbi/types.ts';
import { loadCatalog } from './listMetrics.ts';
import { toolResult } from './result.ts';
import { markdownTable } from './table.ts';

export const QUERY_METRICS_DESCRIPTION =
  'Compute certified metrics, optionally grouped by dimensions, filtered, and limited to a time range. Use metric ' +
  'names, tables ("db.table") and columns exactly as list_metrics returns them. Numbers come from the same engine as ' +
  'RocketBI dashboards. chart_type says how the result would be saved as a widget (table, number, line, column).';

export const MAX_ROWS = 200;
/** Rows asked of the server: enough to count the rows of most results, which are cut to MAX_ROWS for the AI. */
export const FETCH_ROWS = 5000;

export const CHART_TYPES = ['table', 'number', 'line', 'column'] as const;
export type ChartType = (typeof CHART_TYPES)[number];

const filterSchema = z.object({
  table: z.string().describe('"db.table" as list_metrics shows it'),
  column: z.string(),
  op: z.enum(FILTER_OPS),
  value: z.string().optional().describe('for eq, neq, gt, gte, lt, lte'),
  values: z.array(z.string()).optional().describe('for in, not_in; [min, max] for between')
});

export const queryShape = {
  metrics: z.array(z.string()).min(1).describe('metric names from list_metrics'),
  dimensions: z
    .array(
      z.object({
        table: z.string().describe('"db.table" as list_metrics shows it'),
        column: z.string(),
        time_grain: z.enum(['day', 'week', 'month', 'quarter', 'year']).optional().describe('groups a date column by period')
      })
    )
    .optional(),
  filters: z.array(filterSchema).optional().describe('every filter must hold'),
  time_range: z
    .object({
      from: z.string().describe('yyyy-MM-dd, included'),
      to: z.string().describe('yyyy-MM-dd, excluded')
    })
    .optional()
    .describe("applied to each metric's own time field"),
  chart_type: z.enum(CHART_TYPES).optional().describe('default table'),
  limit: z.number().int().positive().optional().describe(`rows to return, at most ${MAX_ROWS}`)
};

export const queryInputSchema = z.object(queryShape);
export type QueryInput = z.infer<typeof queryInputSchema>;

/** The `POST /semantic/query` body of a tool input, checked against the catalog; throws a message the AI can act on. */
export function toSemanticQuery(catalog: CatalogMetric[], input: QueryInput): JsonObject {
  const byName = new Map(catalog.map(m => [m.name, m]));
  const unknown = input.metrics.filter(name => !byName.has(name));
  if (unknown.length) {
    throw new Error(
      `unknown metric ${unknown.map(n => `'${n}'`).join(', ')}: call list_metrics to see available metric names`
    );
  }
  const metrics = input.metrics.map(name => byName.get(name) as CatalogMetric);
  const columnType = (table: string, column: string, use: string): string => {
    let type: string | undefined;
    for (const m of metrics) {
      const t = m.tables.find(t => tableName(t) === table);
      if (!t) {
        throw new Error(
          `metric '${m.name}' cannot be ${use} by ${table}.${column}: the table is not one of its tables, call list_metrics to see them`
        );
      }
      const c = t.columns.find(c => c.name === column);
      if (!c) throw new Error(`table ${table} has no column '${column}': call list_metrics to see its columns`);
      type = c.type;
    }
    return type as string;
  };

  const dimensions = (input.dimensions ?? []).map(d => ({
    field: tableField(d.table, d.column, columnType(d.table, d.column, 'grouped')),
    ...(d.time_grain && { time_grain: d.time_grain })
  }));
  const filters = (input.filters ?? []).map((f: ToolFilter) => toCondition(f, columnType(f.table, f.column, 'filtered')));
  return {
    metric_ids: metrics.map(m => m.id),
    dimensions,
    filters,
    ...(input.time_range && { time_range: input.time_range }),
    limit: FETCH_ROWS + 1,
    chart_type: input.chart_type ?? 'table'
  };
}

/** Runs a tool query as the user; the catalog is read once per call. */
export async function runQuery(client: RocketBi, input: QueryInput): Promise<SemanticQueryResponse> {
  const body = toSemanticQuery(await loadCatalog(client), input);
  return client.post<SemanticQueryResponse>('/semantic/query', body);
}

export async function queryMetrics(client: RocketBi, input: QueryInput): Promise<CallToolResult> {
  const response = await runQuery(client, input);
  const keep = Math.min(input.limit ?? MAX_ROWS, MAX_ROWS);
  const counted = response.records.length <= FETCH_ROWS;
  const rows = response.records.slice(0, keep);
  const truncated = response.records.length > rows.length;
  const structured = {
    headers: response.headers,
    rows,
    total_rows: counted ? response.records.length : null,
    truncated,
    chart_type: input.chart_type ?? 'table',
    query_setting: response.query_setting ?? null,
    unsavable_reason: response.unsavable_reason ?? null
  };
  return toolResult(describe(structured, counted), structured);
}

function describe(r: { headers: string[]; rows: unknown[][]; total_rows: number | null; truncated: boolean; unsavable_reason: string | null }, counted: boolean): string {
  const notes: string[] = [];
  if (r.truncated) {
    notes.push(`Showing ${r.rows.length} of ${counted ? r.total_rows : `more than ${FETCH_ROWS}`} rows.`);
  } else {
    notes.push(`${r.rows.length} rows.`);
  }
  notes.push(r.unsavable_reason ? `Cannot be saved as a widget: ${r.unsavable_reason}.` : 'Can be saved as a widget with save_widget.');
  return `${markdownTable(r.headers, r.rows)}\n\n${notes.join(' ')}`;
}
