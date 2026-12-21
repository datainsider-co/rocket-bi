import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { RocketBi } from '../rocketbi/client.ts';
import { dashboardUrl } from '../rocketbi/links.ts';
import { toolResult } from './result.ts';

export const SEARCH_DASHBOARDS_DESCRIPTION =
  'Find RocketBI dashboards the user can open, by a word of their name. Returns ids to pass to show_dashboard or ' +
  'save_widget, and a link to open each dashboard on the web.';

export const MAX_DASHBOARDS = 20;

export interface SearchDashboardsInput {
  keyword: string;
  limit?: number | undefined;
}

interface DirectoryJson {
  name: string;
  dashboard_id?: number | null;
  updated_date?: number | null;
  owner?: { username?: string; full_name?: string | null; email?: string | null } | null;
}

export interface FoundDashboard {
  id: number;
  name: string;
  owner: string | null;
  updated_at: string | null;
  url: string;
}

export async function searchDashboards(client: RocketBi, webUrl: string, input: SearchDashboardsInput): Promise<CallToolResult> {
  const size = Math.min(input.limit ?? MAX_DASHBOARDS, MAX_DASHBOARDS);
  const page = await client.post<{ data: DirectoryJson[]; total: number }>('/directories/dashboards/search', {
    keyword: input.keyword,
    from: 0,
    size
  });
  const dashboards: FoundDashboard[] = page.data
    .filter(d => typeof d.dashboard_id === 'number')
    .map(d => ({
      id: d.dashboard_id as number,
      name: d.name,
      owner: d.owner?.full_name || d.owner?.email || d.owner?.username || null,
      updated_at: typeof d.updated_date === 'number' && d.updated_date > 0 ? new Date(d.updated_date).toISOString() : null,
      url: dashboardUrl(webUrl, d.dashboard_id as number, d.name)
    }));
  const text = dashboards.length
    ? `${dashboards.map(d => `${d.id}: ${d.name}${d.owner ? ` (owner ${d.owner})` : ''} ${d.url}`).join('\n')}` +
      (page.total > dashboards.length ? `\n\n${page.total} dashboards match; showing ${dashboards.length}.` : '')
    : `No dashboard you can open matches '${input.keyword}'.`;
  return toolResult(text, { dashboards, total: page.total });
}
