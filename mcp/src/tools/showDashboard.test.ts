import { describe, expect, it } from 'vitest';
import { RocketBiError } from '../rocketbi/client.ts';
import { FakeRocketBi, catalog } from '../testing/fakeRocketBi.ts';
import { showDashboard, type DashboardWidget } from './showDashboard.ts';

const revenueTable = {
  class_name: 'chart_v3',
  id: 1,
  name: 'Doanh thu theo vùng',
  extra_data: { current_chart_type: 'flatten_table' },
  setting: {
    class_name: 'table_chart_setting',
    columns: [
      { name: 'region', function: { class_name: 'group', field: {} } },
      { name: 'doanh_thu', function: { class_name: 'metric', metric_id: 7, metric_name: 'doanh_thu' } },
      { name: 'old', function: { class_name: 'metric', metric_id: 99, metric_name: 'old_metric' } }
    ],
    options: { class_name: 'flatten_table_setting', options: { title: { text: 'x' } } }
  }
};
const orderNumber = {
  class_name: 'chart_v3',
  id: 2,
  name: 'Số đơn',
  setting: { class_name: 'number_chart_setting', value: {}, options: { class_name: 'number_chart_setting' } }
};
const note = { class_name: 'text_widget', id: 3, name: 'Ghi chú', content: 'hi' };
const regionFilter = {
  class_name: 'chart_v3',
  id: 4,
  name: 'Vùng',
  setting: { class_name: 'tab_control_chart_setting', options: { class_name: 'tab_filter_chart_setting' } }
};

function fake(queryFails = true) {
  return new FakeRocketBi({
    'GET /dashboards/5': { id: 5, name: 'Bán hàng', widgets: [revenueTable, orderNumber, note, regionFilter] },
    'GET /semantic/catalog': catalog,
    'POST /chart/query': (body: unknown) => {
      const setting = (body as { query_setting: { class_name: string } }).query_setting;
      if (setting.class_name === 'number_chart_setting' && queryFails) throw new RocketBiError(400, 'table sales.orders not found');
      return {
        class_name: 'json_table_response',
        headers: [{ key: '0', label: 'region' }, { key: '1', label: 'doanh_thu' }],
        records: Array.from({ length: 60 }, (_, i) => ({ '0': `r${i}`, '1': i })),
        total: 75
      };
    }
  });
}

describe('show_dashboard', () => {
  it('reads every chart with its metrics, and reports a failing chart without hiding the others', async () => {
    const client = fake();
    const result = await showDashboard(client, 'http://web', { dashboard_id: 5 });
    const s = result.structuredContent as { filters_applied: string; url: string; widgets: DashboardWidget[] };

    expect(s.filters_applied).toBe('widget_only');
    expect(s.url).toBe('http://web/dashboard/ban-hang-5');
    expect(s.widgets.map(w => w.id)).toEqual([1, 2]);

    const [table, number] = s.widgets;
    expect(table?.chart_type).toBe('flatten_table');
    expect(table?.metrics).toEqual([
      { name: 'doanh_thu', display_name: 'Doanh thu', direction: 'up_is_good', targets: catalog[0]?.targets },
      { name: 'old_metric', display_name: null, direction: null, targets: [] }
    ]);
    expect(table?.headers).toEqual(['region', 'doanh_thu']);
    expect(table?.rows).toHaveLength(50);
    expect(table).toMatchObject({ total_rows: 75, truncated: true });
    expect(number?.error).toBe('table sales.orders not found');
    expect(number?.rows).toEqual([]);
  });

  it('queries each chart as web-v2 does, within its dashboard', async () => {
    const client = fake(false);
    await showDashboard(client, 'http://web', { dashboard_id: 5 });

    const [tableQuery, numberQuery] = client.posted('/chart/query') as Record<string, unknown>[];
    expect(tableQuery).toMatchObject({ from: 0, size: 51, dashboard_id: 5, chart_id: 1, filter_requests: [], use_boost: false });
    expect((tableQuery?.['query_setting'] as Record<string, unknown>)['options']).toEqual({});
    expect(numberQuery).toMatchObject({ from: -1, size: -1, chart_id: 2 });
  });

  it('tells the AI the dashboard filters were not applied', async () => {
    const result = await showDashboard(fake(), 'http://web', { dashboard_id: 5 });
    const text = (result.content[0] as { text: string }).text;
    expect(text).toContain('not applied');
    expect(text).toContain('metric doanh_thu: direction up_is_good; targets: 1000000 per month from 2026-01-01');
  });
});
