import { describe, expect, it } from 'vitest';
import {
  getWarehouseSection,
  metricEditPath,
  metricIdFromParam,
  metricPath,
  METRICS_PATH,
  NEW_METRIC_PATH,
  WarehouseSection
} from './warehouse.utils';

describe('getWarehouseSection', () => {
  it.each([
    [WarehouseSection.Databases, 'All Databases', 'di-icon-database', '/data-warehouse/databases/all'],
    [WarehouseSection.Schema, 'Schema', 'di-icon-schema', '/data-warehouse/schema'],
    [WarehouseSection.QueryEditor, 'Query Analysis', 'di-icon-query-editor', '/data-warehouse/query-editor'],
    [WarehouseSection.Relationship, 'Relationship', 'di-icon-relationship', '/data-warehouse/relationship'],
    [WarehouseSection.Metrics, 'Metrics', 'di-icon-statistics', '/data-warehouse/metrics']
  ])('%s has its title, icon and path', (key, title, icon, path) => {
    expect(getWarehouseSection(key)).toEqual({ key, title, icon, path });
  });
});

describe('metric paths', () => {
  it('are under the Metrics page', () => {
    expect([METRICS_PATH, NEW_METRIC_PATH, metricPath(7), metricEditPath(7)]).toEqual([
      '/data-warehouse/metrics',
      '/data-warehouse/metrics/new',
      '/data-warehouse/metrics/7',
      '/data-warehouse/metrics/7/edit'
    ]);
  });
});

describe('metricIdFromParam', () => {
  it.each([
    ['7', 7],
    ['1024', 1024]
  ])('reads %j', (param, id) => {
    expect(metricIdFromParam(param)).toBe(id);
  });

  it.each([undefined, '', '0', '007', '-5', '1.5', 'new', 'revenue-7', '99999999999999999999'])('rejects %j', param => {
    expect(metricIdFromParam(param)).toBeUndefined();
  });
});
