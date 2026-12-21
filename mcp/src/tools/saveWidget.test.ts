import { describe, expect, it } from 'vitest';
import { RocketBiError } from '../rocketbi/client.ts';
import { FakeRocketBi, catalog } from '../testing/fakeRocketBi.ts';
import { guard } from './result.ts';
import { saveWidget, type SaveWidgetInput } from './saveWidget.ts';

const setting = {
  class_name: 'table_chart_setting',
  columns: [{ name: 'doanh_thu', function: { class_name: 'metric', metric_id: 7, metric_name: 'doanh_thu' } }],
  options: { class_name: 'flatten_table_setting', options: {} }
};
const query = { metrics: ['doanh_thu'], dimensions: [{ table: 'sales.customers', column: 'region' }] };

function fake(overrides: Record<string, unknown> = {}) {
  return new FakeRocketBi({
    'GET /semantic/catalog': catalog,
    'POST /semantic/query': { headers: [], records: [], query_setting: setting },
    'GET /dashboards/5': { id: 5, name: 'Bán hàng', widget_positions: { '1': { row: 0, height: 10 }, '2': { row: 4, height: 10 } } },
    'POST /dashboards/5/widgets/create': { id: 77 },
    'GET /directories/root': { id: 100 },
    'POST /dashboards/create': { id: 6, name: 'MCP test', widget_positions: {} },
    'POST /dashboards/6/widgets/create': { id: 78 },
    ...overrides
  });
}
const save = (client: FakeRocketBi, input: SaveWidgetInput) => guard(() => saveWidget(client, 'http://web', input));
const text = (r: { content: unknown[] }) => (r.content[0] as { text: string }).text;

describe('save_widget', () => {
  it("adds the server's setting below the dashboard's widgets", async () => {
    const client = fake();
    const result = await save(client, { title: 'Doanh thu theo vùng', query, dashboard_id: 5 });

    expect(result.structuredContent).toEqual({ dashboard_id: 5, widget_id: 77, url: 'http://web/dashboard/ban-hang-5' });
    const created = client.posted('/dashboards/5/widgets/create')[0] as { widget: { setting: typeof setting; name: string }; position: { row: number } };
    expect(created.widget.name).toBe('Doanh thu theo vùng');
    expect(created.widget.setting.columns).toEqual(setting.columns);
    expect(created.position.row).toBe(14);
  });

  it('creates a new dashboard in the root folder of the user', async () => {
    const client = fake();
    const result = await save(client, { title: 't', query: { ...query, chart_type: 'column' }, new_dashboard_name: 'MCP test' });

    expect(client.posted('/dashboards/create')[0]).toEqual({ name: 'MCP test', parent_directory_id: 100 });
    expect(client.posted('/semantic/query')[0]).toMatchObject({ chart_type: 'column' });
    expect(result.structuredContent).toMatchObject({ dashboard_id: 6, widget_id: 78 });
  });

  it('needs exactly one of dashboard_id and new_dashboard_name', async () => {
    const client = fake();
    expect((await save(client, { title: 't', query })).isError).toBe(true);
    expect((await save(client, { title: 't', query, dashboard_id: 5, new_dashboard_name: 'x' })).isError).toBe(true);
    expect(client.calls).toHaveLength(0);
  });

  it('a dashboard the user cannot edit is reported by name', async () => {
    const client = fake({
      'POST /dashboards/5/widgets/create': () => {
        throw new RocketBiError(403, 'Permission denied');
      }
    });
    const result = await save(client, { title: 't', query, dashboard_id: 5 });

    expect(result.isError).toBe(true);
    expect(text(result)).toContain('you cannot edit dashboard Bán hàng');
  });

  it('refuses a query that cannot be saved, with its reason, before touching any dashboard', async () => {
    const reason = 'metrics from different base tables cannot be saved as one widget; save them as separate widgets';
    const client = fake({ 'POST /semantic/query': { headers: [], records: [], query_setting: null, unsavable_reason: reason } });
    const result = await save(client, { title: 't', query, dashboard_id: 5 });

    expect(result.isError).toBe(true);
    expect(text(result)).toContain(reason);
    expect(text(result)).toContain('separate widgets');
    expect(client.calls.map(c => c.path)).not.toContain('/dashboards/5/widgets/create');
  });
});
