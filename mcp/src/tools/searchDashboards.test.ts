import { describe, expect, it } from 'vitest';
import { FakeRocketBi } from '../testing/fakeRocketBi.ts';
import { searchDashboards } from './searchDashboards.ts';

describe('search_dashboards', () => {
  it('asks for at most 20 and links each dashboard on the web', async () => {
    const client = new FakeRocketBi({
      'POST /directories/dashboards/search': {
        data: [{ id: 30, name: 'Doanh thu tuần', dashboard_id: 12, updated_date: 1796000000000, owner: { username: 'u1', full_name: 'An' } }],
        total: 1
      }
    });

    const result = await searchDashboards(client, 'http://web/', { keyword: 'doanh thu', limit: 100 });

    expect(client.posted('/directories/dashboards/search')[0]).toEqual({ keyword: 'doanh thu', from: 0, size: 20 });
    expect(result.structuredContent).toEqual({
      dashboards: [{ id: 12, name: 'Doanh thu tuần', owner: 'An', updated_at: new Date(1796000000000).toISOString(), url: 'http://web/dashboard/doanh-thu-tuan-12' }],
      total: 1
    });
  });

  it('says when nothing matches', async () => {
    const client = new FakeRocketBi({ 'POST /directories/dashboards/search': { data: [], total: 0 } });
    const result = await searchDashboards(client, 'http://web', { keyword: 'kho' });
    expect((result.content[0] as { text: string }).text).toContain("No dashboard you can open matches 'kho'");
  });
});
