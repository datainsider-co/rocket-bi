import { describe, expect, it } from 'vitest';
import {
  Metric,
  metricDetailFromJson,
  metricInputToJson,
  pendingDefinitionOf,
  runningDefinitionOf,
  type MetricInput
} from './Metric';

function simple(column: string) {
  return {
    class_name: 'simple',
    db_name: 'sales',
    tbl_name: 'orders',
    measure: { class_name: 'column', column },
    aggregation: 'SUM',
    filters: [],
    time_field: 'created_at'
  };
}

/** An item of `GET /semantic/metrics`: certified, with an edit waiting for approval. */
const LIST_ITEM = {
  id: 7,
  name: 'revenue',
  display_name: 'Revenue',
  description: 'Money in',
  synonyms: ['doanh thu', 'sales'],
  format: 'currency:VND',
  direction: 'up_is_good',
  status: 'certified',
  published_version_id: 11,
  pending_version_id: 12,
  targets: [
    { grain: 'month', value: 1000.5, valid_from: '2026-01-01', valid_to: '2026-12-31' },
    { grain: 'year', value: 0 }
  ],
  source: 'scan_widget',
  certified_by: 'root',
  certified_at: 1765700000000,
  updated_by: 'root',
  updated_at: 1765800000000,
  evidence: { widget_count: 120, widget_ids: [1, 2], dashboard_ids: [3], measure: 'sales.orders.revenue' },
  definition: simple('amount'),
  pending_definition: simple('net_amount')
};

/** A metric never certified, as `GET /semantic/metrics/:id` sends it: its definition is only in the draft. */
const DRAFT = {
  id: 8,
  name: 'orders',
  display_name: 'Orders',
  description: '',
  synonyms: [],
  direction: 'neutral',
  status: 'draft',
  draft_definition: simple('order_id'),
  targets: [],
  source: 'manual',
  updated_by: 'root',
  updated_at: 1765800000000
};

const version = (id: number, column: string) => ({
  id,
  metric_id: 7,
  definition: simple(column),
  created_by: 'root',
  created_at: 1765700000000 + id
});

describe('Metric', () => {
  it('reads a list item', () => {
    expect(new Metric(LIST_ITEM)).toMatchObject({
      id: 7,
      name: 'revenue',
      displayName: 'Revenue',
      description: 'Money in',
      synonyms: ['doanh thu', 'sales'],
      format: 'currency:VND',
      direction: 'up_is_good',
      status: 'certified',
      publishedVersionId: 11,
      pendingVersionId: 12,
      targets: [
        { grain: 'month', value: 1000.5, validFrom: '2026-01-01', validTo: '2026-12-31' },
        { grain: 'year', value: 0 }
      ],
      source: 'scan_widget',
      certifiedBy: 'root',
      certifiedAt: 1765700000000,
      updatedBy: 'root',
      updatedAt: 1765800000000,
      evidence: { widgetCount: 120, widgetIds: [1, 2], dashboardIds: [3], measure: 'sales.orders.revenue' },
      definition: { kind: 'simple', measure: { kind: 'column', column: 'amount' } },
      pendingDefinition: { kind: 'simple', measure: { kind: 'column', column: 'net_amount' } }
    });
  });

  it.each([LIST_ITEM, DRAFT, { ...LIST_ITEM, status: 'broken', broken_reason: 'column amount not found' }])(
    'writes back what the server sent: $name, $status',
    json => {
      expect(new Metric(json).toJson()).toStrictEqual(json);
    }
  );

  it('leaves the optional fields of a draft undefined', () => {
    const metric = new Metric(DRAFT);

    expect(metric.draftDefinition).toMatchObject({ kind: 'simple', measure: { column: 'order_id' } });
    expect([
      metric.format,
      metric.publishedVersionId,
      metric.pendingVersionId,
      metric.certifiedBy,
      metric.certifiedAt,
      metric.evidence,
      metric.brokenReason,
      metric.definition,
      metric.pendingDefinition
    ]).toEqual(Array.from({ length: 9 }, () => undefined));
  });

  it('reads null like a missing field', () => {
    const metric = new Metric({ ...LIST_ITEM, format: null, evidence: null, pending_version_id: null, pending_definition: null });

    expect([metric.format, metric.evidence, metric.pendingVersionId, metric.pendingDefinition]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined
    ]);
  });

  it('keeps a metric whose definition it does not recognise', () => {
    const metric = new Metric({ ...LIST_ITEM, definition: { class_name: 'cumulative' } });

    expect(metric.name).toBe('revenue');
    expect(metric.definition).toBeUndefined();
  });

  it('falls back to neutral and draft for a direction and status it does not know', () => {
    expect(new Metric({ direction: 'sideways', status: 'archived' })).toMatchObject({ direction: 'neutral', status: 'draft' });
  });

  it.each([null, undefined, 'x'])('accepts %j', json => {
    expect(new Metric(json)).toMatchObject({ id: 0, name: '', synonyms: [], targets: [], direction: 'neutral', status: 'draft' });
  });
});

describe('metricDetailFromJson', () => {
  it('reads the metric and its versions', () => {
    const detail = metricDetailFromJson({ metric: DRAFT, versions: [version(11, 'amount')] });

    expect(detail.metric).toBeInstanceOf(Metric);
    expect(detail.metric.name).toBe('orders');
    expect(detail.versions).toEqual([
      {
        id: 11,
        metricId: 7,
        definition: expect.objectContaining({ kind: 'simple', measure: { kind: 'column', column: 'amount' } }),
        createdBy: 'root',
        createdAt: 1765700000011
      }
    ]);
  });

  it('keeps a version whose definition it does not recognise', () => {
    const detail = metricDetailFromJson({ metric: DRAFT, versions: [{ ...version(11, 'a'), definition: { class_name: 'x' } }] });

    expect(detail.versions).toHaveLength(1);
    expect(detail.versions[0]?.definition).toBeUndefined();
  });
});

describe('runningDefinitionOf and pendingDefinitionOf', () => {
  const { definition: _definition, pending_definition: _pending, ...certified } = LIST_ITEM;
  const versions = [version(10, 'old_amount'), version(11, 'amount'), version(12, 'net_amount')];

  it('find the published and the pending version', () => {
    const detail = metricDetailFromJson({ metric: certified, versions });

    expect(runningDefinitionOf(detail)).toMatchObject({ measure: { column: 'amount' } });
    expect(pendingDefinitionOf(detail)).toMatchObject({ measure: { column: 'net_amount' } });
  });

  it('use the draft of a metric never certified, with nothing pending', () => {
    const detail = metricDetailFromJson({ metric: DRAFT, versions: [] });

    expect(runningDefinitionOf(detail)).toMatchObject({ measure: { column: 'order_id' } });
    expect(pendingDefinitionOf(detail)).toBeUndefined();
  });

  it('are undefined when the versions are missing', () => {
    const detail = metricDetailFromJson({ metric: certified, versions: [] });

    expect(runningDefinitionOf(detail)).toBeUndefined();
    expect(pendingDefinitionOf(detail)).toBeUndefined();
  });
});

describe('metricInputToJson', () => {
  const input: MetricInput = {
    name: 'conversion',
    displayName: 'Conversion',
    description: 'Orders per visit',
    synonyms: ['cr'],
    format: 'percent',
    direction: 'up_is_good',
    definition: { kind: 'ratio', numeratorId: 3, denominatorId: 4 },
    targets: [{ grain: 'month', value: 0.2, validFrom: '2026-01-01' }]
  };

  it('writes every field in snake_case', () => {
    expect(metricInputToJson(input)).toStrictEqual({
      name: 'conversion',
      display_name: 'Conversion',
      description: 'Orders per visit',
      synonyms: ['cr'],
      format: 'percent',
      direction: 'up_is_good',
      definition: { class_name: 'ratio', numerator_id: 3, denominator_id: 4 },
      targets: [{ grain: 'month', value: 0.2, valid_from: '2026-01-01' }]
    });
  });

  it('writes only the fields given, empty ones included', () => {
    expect(metricInputToJson({ description: '', synonyms: [], targets: [], format: undefined })).toStrictEqual({
      description: '',
      synonyms: [],
      targets: []
    });
  });
});
