import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { RocketBi } from '../rocketbi/client.ts';
import { tableName, type CatalogMetric } from '../rocketbi/types.ts';
import { toolResult } from './result.ts';

export const LIST_METRICS_DESCRIPTION =
  'List the certified business metrics of RocketBI (revenue, orders, conversion, ...). Call this first whenever a ' +
  'question is about company data: it gives each metric\'s name to pass to query_metrics, what it means, its format, ' +
  'whether up or down is good (direction), its targets, and the tables and columns it can be grouped or filtered by.';

export interface ListMetricsInput {
  /** Matched against name, display name and synonyms, case ignored. */
  keyword?: string | undefined;
}

export function loadCatalog(client: RocketBi): Promise<CatalogMetric[]> {
  return client.get<CatalogMetric[]>('/semantic/catalog');
}

export function matchesKeyword(metric: CatalogMetric, keyword: string): boolean {
  const needle = keyword.trim().toLowerCase();
  return [metric.name, metric.display_name, ...metric.synonyms].some(s => s.toLowerCase().includes(needle));
}

export async function listMetrics(client: RocketBi, input: ListMetricsInput): Promise<CallToolResult> {
  const catalog = await loadCatalog(client);
  const metrics = input.keyword?.trim() ? catalog.filter(m => matchesKeyword(m, input.keyword ?? '')) : catalog;
  return toolResult(describe(metrics, input.keyword), { metrics });
}

function describe(metrics: CatalogMetric[], keyword: string | undefined): string {
  if (metrics.length === 0) {
    return keyword ? `No certified metric matches '${keyword}'. Call list_metrics without keyword to see them all.` : 'No certified metric yet: an admin certifies metrics on the RocketBI Metrics page.';
  }
  return metrics.map(describeMetric).join('\n\n');
}

function describeMetric(m: CatalogMetric): string {
  const lines = [`${m.name} — ${m.display_name}: ${m.description || '(no description)'}`];
  const facts = [`direction: ${m.direction}`];
  if (m.format) facts.push(`format: ${m.format}`);
  if (m.synonyms.length) facts.push(`synonyms: ${m.synonyms.join(', ')}`);
  lines.push(`  ${facts.join('; ')}`);
  if (m.targets.length) {
    const targets = m.targets.map(t => `${t.value} per ${t.grain}${t.valid_from ? ` from ${t.valid_from}` : ''}${t.valid_to ? ` to ${t.valid_to}` : ''}`);
    lines.push(`  targets: ${targets.join('; ')}`);
  }
  for (const t of m.tables) {
    lines.push(`  table ${tableName(t)}: ${t.columns.map(c => `${c.name} (${c.type})`).join(', ')}`);
  }
  return lines.join('\n');
}
