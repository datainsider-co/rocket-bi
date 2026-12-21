import { vi } from 'vitest';
import { LoginResponse } from '@/core/auth/LoginResponse';
import type { JsonObject } from '@/core/json/json';
import { Metric, metricDetailFromJson, metricInputToJson, type MetricDetail } from '@/core/semantic/Metric';
import type { SemanticService } from '@/core/semantic/SemanticService';
import { ADMIN_ROLE_ID } from './metrics.utils';

/** Test-only: a simple definition as the server sends it, `SUM(amount)` of `sales.orders` over `created_at`. */
export function definitionJson(overrides: JsonObject = {}): JsonObject {
  return {
    class_name: 'simple',
    db_name: 'sales',
    tbl_name: 'orders',
    measure: { class_name: 'column', column: 'amount' },
    aggregation: 'SUM',
    filters: [],
    time_field: 'created_at',
    ...overrides
  };
}

/**
 * Test-only: an item of `GET /semantic/metrics`, a certified simple metric without pending changes. Overrides are in
 * the server's snake_case; `undefined` leaves a field out.
 */
export function metricJson(overrides: JsonObject = {}): JsonObject {
  return {
    id: 7,
    name: 'revenue',
    display_name: 'Revenue',
    description: 'Money in',
    synonyms: ['sales'],
    format: 'currency:USD',
    direction: 'up_is_good',
    status: 'certified',
    published_version_id: 11,
    targets: [],
    source: 'scan_widget',
    certified_by: 'root',
    certified_at: 1765700000000,
    updated_by: 'root',
    updated_at: 1765700000000,
    evidence: { widget_count: 12, widget_ids: [1, 2], dashboard_ids: [3] },
    definition: definitionJson(),
    ...overrides
  };
}

/** Test-only: `metricJson` read by the client. */
export function aMetric(overrides: JsonObject = {}): Metric {
  return new Metric(metricJson(overrides));
}

/**
 * Test-only: `metricJson` as `GET /semantic/metrics/:id` gives it: `definition` and `pending_definition` are not on the
 * metric but in the versions named by `published_version_id` and `pending_version_id`.
 */
export function aMetricDetail(overrides: JsonObject = {}): MetricDetail {
  const { definition, pending_definition: pendingDefinition, ...metric } = metricJson(overrides);
  const versions = [
    { id: metric['published_version_id'], definition, created_by: 'root', created_at: 1765700000000 },
    { id: metric['pending_version_id'], definition: pendingDefinition, created_by: 'root', created_at: 1765800000000 }
  ].filter(version => typeof version.id === 'number');
  return metricDetailFromJson({ metric, versions: versions.map(version => ({ ...version, metric_id: metric['id'] })) });
}

/** Test-only: a logged-in organization admin, for `fakeAuthenticationService`. */
export function anAdmin(): LoginResponse {
  return new LoginResponse({ user_info: { username: 'root', roles: [ADMIN_ROLE_ID] } });
}

/**
 * Test-only: an organization without metrics, where nothing uses a metric and queries give no rows. `get` finds any id
 * (`aMetricDetail`), writes answer with what they were given, and a formula is read as one column.
 */
export function fakeSemanticService(overrides: Partial<SemanticService> = {}): SemanticService {
  return {
    list: vi.fn<SemanticService['list']>(async () => ({ total: 0, data: [] })),
    get: vi.fn<SemanticService['get']>(async id => aMetricDetail({ id })),
    create: vi.fn<SemanticService['create']>(async input => aMetric(metricInputToJson(input))),
    update: vi.fn<SemanticService['update']>(async (id, input) => aMetric({ id, ...metricInputToJson(input) })),
    remove: vi.fn<SemanticService['remove']>(async () => {}),
    certify: vi.fn<SemanticService['certify']>(async ids => ids.map(id => aMetric({ id }))),
    discardPending: vi.fn<SemanticService['discardPending']>(async id => aMetric({ id })),
    scan: vi.fn<SemanticService['scan']>(async () => ({
      created: 0,
      evidenceUpdated: 0,
      broken: 0,
      recovered: 0,
      cardinalitiesInferred: 0,
      skippedWidgets: 0
    })),
    usage: vi.fn<SemanticService['usage']>(async () => []),
    ratiosUsing: vi.fn<SemanticService['ratiosUsing']>(async () => []),
    parseMeasure: vi.fn<SemanticService['parseMeasure']>(async (_dbName, _tblName, expression) => ({ kind: 'column', column: expression })),
    query: vi.fn<SemanticService['query']>(async () => ({ headers: [], records: [] })),
    preview: vi.fn<SemanticService['preview']>(async () => ({ headers: [], records: [] })),
    ...overrides
  };
}
