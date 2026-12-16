import { describe, expect, it } from 'vitest';
import type { JsonObject } from '@/core/json/json';
import type { SimpleDefinition } from '@/core/semantic/MetricDefinition';
import { definitionOf } from '@/core/semantic/MetricDefinition';
import type { MetricUsage } from '@/core/semantic/SemanticResults';
import type { DatabaseSchema } from '@/core/schema/SchemaService';
import { aMetric, aMetricDetail, definitionJson } from '../testing';
import {
  definitionDetailText,
  directionLabel,
  filterText,
  formatLabel,
  formulaOf,
  grainLabel,
  hasRatio,
  metricTitle,
  pendingVersionOf,
  runningUnavailableReason,
  sameFormulaLabel,
  sourceLabel,
  tableOfDefinition,
  usageByDashboard,
  versionRowsOf
} from './metricDetail.utils';

const field = (name: string, type = 'string'): JsonObject => ({
  class_name: 'table_field',
  db_name: 'sales',
  tbl_name: 'orders',
  field_name: name,
  field_type: type
});
const equal = (name: string, value: string): JsonObject => ({ class_name: 'equal', field: field(name), value });
const and = (...conditions: JsonObject[]): JsonObject => ({ class_name: 'and', conditions });
const or = (...conditions: JsonObject[]): JsonObject => ({ class_name: 'or', conditions });

const ORDERS = { dbName: 'sales', name: 'orders', columns: [{ name: 'status', displayName: 'Order status', type: 'string' }] };
const simple = (overrides: JsonObject = {}) => definitionOf(definitionJson(overrides)) as SimpleDefinition;
const RATIO: JsonObject = { class_name: 'ratio', numerator_id: 8, denominator_id: 9 };

describe('metricTitle', () => {
  it('is the display name, else the code', () => {
    expect(metricTitle(aMetric())).toBe('Revenue');
    expect(metricTitle(aMetric({ display_name: '' }))).toBe('revenue');
  });
});

describe('labels', () => {
  it.each([
    ['up_is_good', 'Up is good'],
    ['down_is_good', 'Down is good'],
    ['neutral', 'Neutral']
  ] as const)('names the direction %s', (direction, label) => {
    expect(directionLabel(direction)).toBe(label);
  });

  it.each([
    [undefined, 'Number'],
    ['number', 'Number'],
    ['percent', 'Percent'],
    ['currency:VND', 'Currency (VND)']
  ])('names the format %s', (format, label) => {
    expect(formatLabel(format)).toBe(label);
  });

  it.each([
    ['scan_widget', 'Scanned from widgets'],
    ['scan_measure', 'Scanned from measures'],
    ['manual', 'Created manually'],
    ['import', 'import'],
    ['', '--']
  ])('names the source "%s"', (source, label) => {
    expect(sourceLabel(source)).toBe(label);
  });

  it.each([
    ['month', 'Month'],
    ['', '--']
  ])('names the grain "%s"', (grain, label) => {
    expect(grainLabel(grain)).toBe(label);
  });

  it.each([
    [12, '12 widgets with the same formula'],
    [1, '1 widget with the same formula'],
    [0, '0 widgets with the same formula']
  ])('counts %i widgets with the same formula', (widgetCount, label) => {
    expect(sameFormulaLabel({ widgetCount, widgetIds: [], dashboardIds: [] })).toBe(label);
  });

  it('has no count for a metric no scan has seen', () => {
    expect(sameFormulaLabel(undefined)).toBeUndefined();
  });
});

describe('hasRatio', () => {
  it('is false when every definition is simple', () => {
    expect(hasRatio(aMetricDetail())).toBe(false);
  });

  it.each([
    ['running', { definition: RATIO }],
    ['pending', { pending_version_id: 12, pending_definition: RATIO }],
    ['draft', { status: 'draft', published_version_id: undefined, draft_definition: RATIO }]
  ])('is true when the %s one is a ratio', (_name, overrides) => {
    expect(hasRatio(aMetricDetail(overrides))).toBe(true);
  });
});

describe('runningUnavailableReason', () => {
  it('is undefined for a metric that can be queried', () => {
    expect(runningUnavailableReason(aMetricDetail(), new Map())).toBeUndefined();
  });

  it('says why a broken metric is', () => {
    expect(runningUnavailableReason(aMetricDetail({ status: 'broken', broken_reason: 'table gone' }), new Map())).toBe('table gone');
    expect(runningUnavailableReason(aMetricDetail({ status: 'broken' }), new Map())).toBe('This metric is broken');
  });

  it('reads the published version, which the metric itself does not carry', () => {
    const detail = aMetricDetail({ definition: definitionJson({ time_field: undefined }) });
    expect(runningUnavailableReason(detail, new Map())).toBe('This metric has no time field');
  });

  it("finds what is wrong with a ratio's component", () => {
    const byId = new Map([[8, aMetric({ id: 8, display_name: 'Cost', status: 'broken' })]]);
    expect(runningUnavailableReason(aMetricDetail({ definition: RATIO }), byId)).toBe('"Cost" is broken');
  });
});

describe('pendingVersionOf', () => {
  it('is the version waiting for approval, if any', () => {
    const detail = aMetricDetail({ pending_version_id: 12, pending_definition: definitionJson() });
    expect(pendingVersionOf(detail)).toMatchObject({ id: 12, createdBy: 'root', createdAt: 1765800000000 });
    expect(pendingVersionOf(aMetricDetail())).toBeUndefined();
  });
});

describe('versionRowsOf', () => {
  const detail = aMetricDetail({ pending_version_id: 12, pending_definition: definitionJson({ aggregation: 'AVG' }) });

  it('lists the newest first and tags the running and the pending one', () => {
    expect(versionRowsOf(detail, true).map(row => [row.version.id, row.state])).toEqual([
      [12, 'pending'],
      [11, 'running']
    ]);
    expect(detail.versions.map(version => version.id)).toEqual([11, 12]);
  });

  it('leaves the pending one out when it must not show', () => {
    expect(versionRowsOf(detail, false).map(row => row.version.id)).toEqual([11]);
  });

  it('keeps replaced versions, without a tag, and those that cannot be read', () => {
    const replaced = { ...detail, versions: [{ id: 5, metricId: 7, createdBy: 'an', createdAt: 1 }, ...detail.versions] };
    expect(versionRowsOf(replaced, false).map(row => [row.version.id, row.state])).toEqual([
      [11, 'running'],
      [5, undefined]
    ]);
  });

  it('is empty for a metric never certified', () => {
    expect(versionRowsOf(aMetricDetail({ status: 'draft', published_version_id: undefined }), true)).toEqual([]);
  });
});

describe('usageByDashboard', () => {
  const usage = (dashboardId: number, widgetId: number): MetricUsage => ({
    dashboardId,
    dashboardName: `D${dashboardId}`,
    widgetId,
    widgetName: `W${widgetId}`
  });

  it('puts the widgets of a dashboard together, in the order they came', () => {
    const groups = usageByDashboard([usage(3, 1), usage(4, 2), usage(3, 5)]);
    expect(groups.map(group => [group.name, group.widgets.map(widget => widget.name)])).toEqual([
      ['D3', ['W1', 'W5']],
      ['D4', ['W2']]
    ]);
  });

  it('names what has no name by its id', () => {
    const [group] = usageByDashboard([{ dashboardId: 3, dashboardName: '', widgetId: 5, widgetName: ' ' }]);
    expect(group).toEqual({ id: 3, name: 'Dashboard #3', widgets: [{ id: 5, name: 'Widget #5' }] });
  });

  it('is empty without usage', () => {
    expect(usageByDashboard([])).toEqual([]);
  });
});

describe('filterText', () => {
  it('is empty without filters', () => {
    expect(filterText([], ORDERS)).toBe('');
  });

  it('names columns as the table does, and as they are called when it does not know them', () => {
    expect(filterText([equal('status', 'paid')], ORDERS)).toMatch(/^Order status .* paid$/);
    expect(filterText([equal('status', 'paid')], { ...ORDERS, columns: [] })).toMatch(/^status .* paid$/);
  });

  it('joins the filters with "and": all of them have to hold', () => {
    expect(filterText([equal('city', 'Hue'), equal('kind', 'web')], ORDERS)).toMatch(/^city .* Hue and kind .* web$/);
  });

  it('reads a lone "or" as it is', () => {
    expect(filterText([or(and(equal('city', 'Hue'), equal('kind', 'web')), equal('city', 'Hanoi'))], ORDERS)).toMatch(
      /^city .* Hue and kind .* web or city .* Hanoi$/
    );
  });

  it('keeps an "or" beside other filters apart, with all its conditions', () => {
    expect(filterText([or(equal('city', 'Hue'), equal('city', 'Hanoi')), equal('kind', 'web')], ORDERS)).toMatch(
      /^\(city .* Hue or city .* Hanoi\) and kind .* web$/
    );
  });

  it('counts a condition it has no words for', () => {
    expect(filterText([equal('kind', 'web'), { class_name: 'unheard_of' }], ORDERS)).toMatch(/^kind .* web and 1 other condition$/);
  });
});

describe('formulaOf', () => {
  it('leaves the filters out', () => {
    expect(formulaOf(simple({ filters: [equal('status', 'paid')] }))).toBe('SUM(amount)');
  });
});

describe('definitionDetailText', () => {
  it('says the table, the filters and the time field', () => {
    expect(definitionDetailText(simple({ filters: [equal('status', 'paid')] }), ORDERS)).toMatch(
      /^sales\.orders · Order status .* paid · by created_at$/
    );
  });

  it('works without the table and leaves out what there is not', () => {
    expect(definitionDetailText(simple({ time_field: undefined }))).toBe('sales.orders');
  });

  it('has nothing to add for a ratio or a definition that cannot be read', () => {
    expect(definitionDetailText({ kind: 'ratio', numeratorId: 8, denominatorId: 9 })).toBe('');
    expect(definitionDetailText(undefined)).toBe('');
  });
});

describe('tableOfDefinition', () => {
  const database: DatabaseSchema = { name: 'sales', tables: [ORDERS] };

  it('finds the table in its database', () => {
    expect(tableOfDefinition(simple(), database)).toBe(ORDERS);
  });

  it('stands in for a table that is gone or not loaded', () => {
    const standIn = { dbName: 'sales', name: 'orders', columns: [] };
    expect(tableOfDefinition(simple(), { name: 'sales', tables: [] })).toEqual(standIn);
    expect(tableOfDefinition(simple())).toEqual(standIn);
  });
});
