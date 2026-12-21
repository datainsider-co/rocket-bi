import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { RocketBiError, type RocketBi } from '../rocketbi/client.ts';
import { dashboardUrl } from '../rocketbi/links.ts';
import type { JsonObject } from '../rocketbi/types.ts';
import { bottomPosition, buildChartWidget } from '../rocketbi/widget.ts';
import { queryInputSchema, runQuery } from './queryMetrics.ts';
import { toolResult } from './result.ts';

export const SAVE_WIDGET_DESCRIPTION =
  'Save a metric query as a chart on a RocketBI dashboard, only when the user asks to save or add it. Pass the same ' +
  'query as query_metrics, and either dashboard_id (an existing dashboard the user can edit, from search_dashboards) ' +
  'or new_dashboard_name (creates a dashboard). The chart keeps its link to the metrics and its time range as a filter. ' +
  'It is added below the other charts; nothing existing is changed.';

export const saveShape = {
  title: z.string().min(1).describe('chart title'),
  query: queryInputSchema.describe('the query_metrics input to save'),
  dashboard_id: z.number().int().optional().describe('existing dashboard to add the chart to'),
  new_dashboard_name: z.string().min(1).optional().describe('name of a new dashboard to create for the chart')
};

const saveInputSchema = z.object(saveShape);
export type SaveWidgetInput = z.infer<typeof saveInputSchema>;

interface DashboardJson {
  id: number;
  name: string;
  widget_positions?: Record<string, { row: number; height: number }> | null;
}

export async function saveWidget(client: RocketBi, webUrl: string, input: SaveWidgetInput): Promise<CallToolResult> {
  const hasId = input.dashboard_id !== undefined;
  const hasName = input.new_dashboard_name !== undefined;
  if (hasId === hasName) {
    throw new Error('pass exactly one of dashboard_id (an existing dashboard) or new_dashboard_name (a new one)');
  }

  // The setting is always the server's, from the query itself: a setting written by the AI is never saved.
  const response = await runQuery(client, input.query);
  if (!response.query_setting) {
    const reason = response.unsavable_reason ?? 'the query cannot be saved as one widget';
    throw new Error(`cannot save this query: ${reason}. Save them as separate widgets, one query each.`);
  }

  const chartType = input.query.chart_type ?? 'table';
  const dashboard = hasId ? await client.get<DashboardJson>(`/dashboards/${input.dashboard_id}`) : await createDashboard(client, input.new_dashboard_name as string);
  const position = bottomPosition(Object.values(dashboard.widget_positions ?? {}), chartType);
  const widget = await client
    .post<JsonObject>(`/dashboards/${dashboard.id}/widgets/create`, {
      widget: buildChartWidget(input.title, response.query_setting, chartType),
      position
    })
    .catch((e: unknown) => {
      if (e instanceof RocketBiError && e.status === 403) {
        throw new Error(`you cannot edit dashboard ${dashboard.name}: pick another one or pass new_dashboard_name`);
      }
      throw e;
    });

  const url = dashboardUrl(webUrl, dashboard.id, dashboard.name);
  const structured = { dashboard_id: dashboard.id, widget_id: Number(widget['id']), url };
  return toolResult(`Saved "${input.title}" to dashboard ${dashboard.name}: ${url}`, structured);
}

/** A new dashboard in the user's root folder. */
async function createDashboard(client: RocketBi, name: string): Promise<DashboardJson> {
  const root = await client.get<{ id: number }>('/directories/root');
  return client.post<DashboardJson>('/dashboards/create', { name, parent_directory_id: root.id });
}
