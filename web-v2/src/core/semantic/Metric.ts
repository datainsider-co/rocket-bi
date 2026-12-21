import Deneric from 'deneric2';
import { asArray, asNumber, asRecord, asString, isRecord, withoutUndefined, type JsonObject } from '@/core/json/json';
import { definitionOf, definitionToJson, type MetricDefinition } from './MetricDefinition';

export const METRIC_STATUSES = ['draft', 'certified', 'broken'] as const;
export type MetricStatus = (typeof METRIC_STATUSES)[number];

export const DIRECTIONS = ['up_is_good', 'down_is_good', 'neutral'] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** A goal per `grain` (`day`, `week`, `month`, `quarter` or `year`). */
export interface MetricTarget {
  grain: string;
  value: number;
  validFrom?: string;
  validTo?: string;
}

/**
 * What the last scan found: how many widgets compute the same formula, at most 50 of their ids, and the
 * `db.tbl.column` of the measure the metric came from. Widgets linked to the metric are `SemanticService.usage`.
 */
export interface MetricEvidence {
  widgetCount: number;
  widgetIds: number[];
  dashboardIds: number[];
  measure?: string;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function numbersOf(value: unknown): number[] {
  return asArray(value).filter(item => typeof item === 'number');
}

function metricTargetFromJson(value: unknown): MetricTarget {
  const json = asRecord(value);
  return {
    grain: asString(json['grain']),
    value: asNumber(json['value']),
    validFrom: optionalString(json['valid_from']),
    validTo: optionalString(json['valid_to'])
  };
}

function metricTargetToJson(target: MetricTarget): JsonObject {
  return withoutUndefined({
    grain: target.grain,
    value: target.value,
    valid_from: target.validFrom,
    valid_to: target.validTo
  });
}

function metricEvidenceFromJson(value: unknown): MetricEvidence | undefined {
  if (!isRecord(value)) return undefined;
  return {
    widgetCount: asNumber(value['widget_count']),
    widgetIds: numbersOf(value['widget_ids']),
    dashboardIds: numbersOf(value['dashboard_ids']),
    measure: optionalString(value['measure'])
  };
}

function metricEvidenceToJson(evidence: MetricEvidence): JsonObject {
  return withoutUndefined({
    widget_count: evidence.widgetCount,
    widget_ids: evidence.widgetIds,
    dashboard_ids: evidence.dashboardIds,
    measure: evidence.measure
  });
}

/**
 * Backend `Metric`, and `MetricListItem` which adds `definition` and `pending_definition`. The server's `org_id`,
 * `user_modified` and `scan_key` are not kept. Optional fields and unions are read by hand: a deneric schema would
 * turn a missing one into an empty value.
 */
export class Metric extends Deneric {
  id = 0;
  /** The code other things refer to; it never changes. */
  name = '';
  displayName = '';
  description = '';
  synonyms: string[] = [];
  /** `number`, `percent` or `currency:<ISO code>`. */
  format?: string;
  direction: Direction = 'neutral';
  status: MetricStatus = 'draft';
  publishedVersionId?: number;
  /** An edit of a certified metric, waiting for approval. */
  pendingVersionId?: number;
  /** The definition of a metric never certified. */
  draftDefinition?: MetricDefinition;
  targets: MetricTarget[] = [];
  source = '';
  certifiedBy?: string;
  certifiedAt?: number;
  updatedBy = '';
  updatedAt = 0;
  evidence?: MetricEvidence;
  brokenReason?: string;
  /** The definition in effect (published, else the draft). Only on list items; see `runningDefinitionOf`. */
  definition?: MetricDefinition;
  /** Only on list items; see `pendingDefinitionOf`. */
  pendingDefinition?: MetricDefinition;

  constructor(json?: unknown) {
    super({
      id: ['id', Number],
      name: ['name', String],
      displayName: ['display_name', String],
      description: ['description', String],
      synonyms: ['synonyms', Deneric.Array(String)],
      source: ['source', String],
      updatedBy: ['updated_by', String],
      updatedAt: ['updated_at', Number]
    });
    this.fromJson(json);
    const source = asRecord(json);
    this.format = optionalString(source['format']);
    this.direction = DIRECTIONS.find(item => item === source['direction']) ?? 'neutral';
    this.status = METRIC_STATUSES.find(item => item === source['status']) ?? 'draft';
    this.publishedVersionId = optionalNumber(source['published_version_id']);
    this.pendingVersionId = optionalNumber(source['pending_version_id']);
    this.draftDefinition = definitionOf(source['draft_definition']);
    this.targets = asArray(source['targets']).map(metricTargetFromJson);
    this.certifiedBy = optionalString(source['certified_by']);
    this.certifiedAt = optionalNumber(source['certified_at']);
    this.evidence = metricEvidenceFromJson(source['evidence']);
    this.brokenReason = optionalString(source['broken_reason']);
    this.definition = definitionOf(source['definition']);
    this.pendingDefinition = definitionOf(source['pending_definition']);
  }

  override toJson(): JsonObject {
    return withoutUndefined({
      ...(super.toJson() as JsonObject),
      format: this.format,
      direction: this.direction,
      status: this.status,
      published_version_id: this.publishedVersionId,
      pending_version_id: this.pendingVersionId,
      draft_definition: this.draftDefinition && definitionToJson(this.draftDefinition),
      targets: this.targets.map(metricTargetToJson),
      certified_by: this.certifiedBy,
      certified_at: this.certifiedAt,
      evidence: this.evidence && metricEvidenceToJson(this.evidence),
      broken_reason: this.brokenReason,
      definition: this.definition && definitionToJson(this.definition),
      pending_definition: this.pendingDefinition && definitionToJson(this.pendingDefinition)
    });
  }
}

/** A definition that was certified or proposed once. `definition` is `undefined` when it is not recognised. */
export interface MetricVersion {
  id: number;
  metricId: number;
  definition?: MetricDefinition;
  createdBy: string;
  createdAt: number;
}

/** `GET /semantic/metrics/:id`: versions oldest first, none for a metric never certified. */
export interface MetricDetail {
  metric: Metric;
  versions: MetricVersion[];
}

function metricVersionFromJson(value: unknown): MetricVersion {
  const json = asRecord(value);
  return {
    id: asNumber(json['id']),
    metricId: asNumber(json['metric_id']),
    definition: definitionOf(json['definition']),
    createdBy: asString(json['created_by']),
    createdAt: asNumber(json['created_at'])
  };
}

export function metricDetailFromJson(value: unknown): MetricDetail {
  const json = asRecord(value);
  return { metric: new Metric(json['metric']), versions: asArray(json['versions']).map(metricVersionFromJson) };
}

function versionDefinitionOf(detail: MetricDetail, versionId: number | undefined): MetricDefinition | undefined {
  return detail.versions.find(version => version.id === versionId)?.definition;
}

/** The definition queries use: the published version, else the draft of a metric never certified. */
export function runningDefinitionOf(detail: MetricDetail): MetricDefinition | undefined {
  return versionDefinitionOf(detail, detail.metric.publishedVersionId) ?? detail.metric.draftDefinition;
}

/** The edit of a certified metric that waits for approval. */
export function pendingDefinitionOf(detail: MetricDetail): MetricDefinition | undefined {
  return versionDefinitionOf(detail, detail.metric.pendingVersionId);
}

/** What a form sends to create a metric, or any part of it to update one. Creating needs `name` and `definition`. */
export interface MetricInput {
  name?: string;
  displayName: string;
  description: string;
  synonyms: string[];
  format?: string;
  direction: Direction;
  definition?: MetricDefinition;
  targets: MetricTarget[];
}

/** Fields left `undefined` are not sent: the server then keeps their value (update) or uses its default (create). */
export function metricInputToJson(input: Partial<MetricInput>): JsonObject {
  return withoutUndefined({
    name: input.name,
    display_name: input.displayName,
    description: input.description,
    synonyms: input.synonyms,
    format: input.format,
    direction: input.direction,
    definition: input.definition && definitionToJson(input.definition),
    targets: input.targets?.map(metricTargetToJson)
  });
}
