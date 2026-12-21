import type { RocketBi } from '../rocketbi/client.ts';
import type { CatalogMetric } from '../rocketbi/types.ts';

export interface Call {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
}

type Route = (body: unknown) => unknown;

/** A RocketBI that answers by path and records every call; a route may throw to fail its request. */
export class FakeRocketBi implements RocketBi {
  readonly calls: Call[] = [];
  private readonly routes: Record<string, Route>;

  constructor(routes: Record<string, Route | unknown>) {
    this.routes = Object.fromEntries(
      Object.entries(routes).map(([key, value]) => [key, typeof value === 'function' ? (value as Route) : () => value])
    );
  }

  async get<T>(path: string): Promise<T> {
    return this.answer<T>('GET', path);
  }

  async post<T>(path: string, body: unknown): Promise<T> {
    return this.answer<T>('POST', path, body);
  }

  posted(path: string): unknown[] {
    return this.calls.filter(c => c.method === 'POST' && c.path === path).map(c => c.body);
  }

  private answer<T>(method: 'GET' | 'POST', path: string, body?: unknown): T {
    this.calls.push({ method, path, ...(body !== undefined && { body }) });
    const route = this.routes[`${method} ${path}`];
    if (!route) throw new Error(`no fake route for ${method} ${path}`);
    return route(body) as T;
  }
}

export const revenue: CatalogMetric = {
  id: 7,
  name: 'doanh_thu',
  display_name: 'Doanh thu',
  description: 'Tổng tiền các đơn đã thanh toán',
  synonyms: ['revenue', 'GMV'],
  format: 'currency',
  direction: 'up_is_good',
  targets: [{ grain: 'month', value: 1000000, valid_from: '2026-01-01', valid_to: null }],
  tables: [
    {
      db_name: 'sales',
      tbl_name: 'orders',
      columns: [
        { name: 'created_at', type: 'DateTime', description: '', synonyms: [] },
        { name: 'customer_id', type: 'UInt32', description: '', synonyms: [] }
      ]
    },
    { db_name: 'sales', tbl_name: 'customers', columns: [{ name: 'region', type: 'String', description: '', synonyms: [] }] }
  ]
};

export const visits: CatalogMetric = {
  id: 9,
  name: 'luot_truy_cap',
  display_name: 'Lượt truy cập',
  description: '',
  synonyms: [],
  format: null,
  direction: 'up_is_good',
  targets: [],
  tables: [{ db_name: 'web', tbl_name: 'visits', columns: [{ name: 'visited_at', type: 'Date', description: '', synonyms: [] }] }]
};

export const catalog = [revenue, visits];
