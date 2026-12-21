import type { KyInstance } from 'ky';
import { token } from '@/core/di/Container';
import { asArray, asNumber, asRecord, withoutUndefined, type JsonObject } from '@/core/json/json';
import { ApiError, ApiErrorReason } from '@/shared/http/ApiError';
import { Metric, metricDetailFromJson, metricInputToJson, type MetricDetail, type MetricInput, type MetricStatus } from './Metric';
import { definitionToJson, measureExprOf, type MeasureExpr, type MetricDefinition } from './MetricDefinition';
import {
  metricUsageFromJson,
  scanReportFromJson,
  semanticQueryResultFromJson,
  type MetricUsage,
  type ScanReport,
  type SemanticQueryResult
} from './SemanticResults';

/** `yyyy-MM-dd` or `yyyy-MM-dd HH:mm:ss`; `from` is included, `to` is not. */
export interface TimeRange {
  from: string;
  to: string;
}

export interface MetricListParams {
  status?: MetricStatus;
  keyword?: string;
  from: number;
  /** 1 to 1000. */
  size: number;
  /** By name unless given; `widget_count` puts the metrics most widgets compute first. */
  sort?: 'name' | 'widget_count';
}

export interface MetricPage {
  total: number;
  data: Metric[];
}

export interface SemanticQueryRequest {
  metricIds: number[];
  timeRange?: TimeRange;
}

/** Groups the result by a column (backend `TableField` JSON), by `day`, `week`, `month`, `quarter` or `year` of it if given. */
export interface SemanticDimension {
  field: JsonObject;
  timeGrain?: string;
}

export interface SemanticPreviewRequest {
  definition: MetricDefinition;
  dimensions?: SemanticDimension[];
  timeRange?: TimeRange;
}

/**
 * The organization's metrics. Everyone can read and query them; creating, changing, certifying, scanning and
 * previewing need the organization admin role.
 */
export interface SemanticService {
  list(params: MetricListParams, signal?: AbortSignal): Promise<MetricPage>;
  get(id: number, signal?: AbortSignal): Promise<MetricDetail>;
  create(input: MetricInput): Promise<Metric>;
  /**
   * Changes the fields given, except `name`. A new definition of a certified metric waits for approval as its pending
   * version. `format` can't be cleared, only replaced: send `number` for the default.
   */
  update(id: number, input: Partial<MetricInput>): Promise<Metric>;
  /** Without `force` the server refuses when widgets or ratios use the metric. */
  remove(id: number, force: boolean): Promise<void>;
  /** All or none: one metric that can't be certified fails the whole batch. */
  certify(ids: number[]): Promise<Metric[]>;
  discardPending(id: number): Promise<Metric>;
  scan(): Promise<ScanReport>;
  /** Widgets linked to the metric, unlike `Metric.evidence` which counts widgets with the same formula. */
  usage(id: number, signal?: AbortSignal): Promise<MetricUsage[]>;
  ratiosUsing(id: number, signal?: AbortSignal): Promise<Metric[]>;
  /** Fails with the reason and its position when the formula is wrong or names a column the table does not have. */
  parseMeasure(dbName: string, tblName: string, expression: string, signal?: AbortSignal): Promise<MeasureExpr>;
  query(request: SemanticQueryRequest, signal?: AbortSignal): Promise<SemanticQueryResult>;
  /** Runs a definition that is not saved. */
  preview(request: SemanticPreviewRequest, signal?: AbortSignal): Promise<SemanticQueryResult>;
}

export const SemanticService = token<SemanticService>('SemanticService');

function metricsFromJson(value: unknown): Metric[] {
  return asArray(value).map(item => new Metric(item));
}

function timeRangeToJson(range: TimeRange | undefined): JsonObject | undefined {
  return range && { from: range.from, to: range.to };
}

function dimensionToJson({ field, timeGrain }: SemanticDimension): JsonObject {
  return withoutUndefined({ field, time_grain: timeGrain });
}

/** A scan reads every dashboard and table of the organization within the request. */
const SCAN_TIMEOUT_MS = 5 * 60_000;

/** Paths and field names are the backend's (`SemanticController`, Jackson SNAKE_CASE). */
export class HttpSemanticService implements SemanticService {
  constructor(private readonly http: KyInstance) {}

  async list({ status, keyword, sort, from, size }: MetricListParams, signal?: AbortSignal): Promise<MetricPage> {
    const searchParams = withoutUndefined({ status, keyword: keyword || undefined, sort, from, size });
    const json = asRecord(await this.http.get('semantic/metrics', { searchParams, signal }).json());
    return { total: asNumber(json['total']), data: metricsFromJson(json['data']) };
  }

  async get(id: number, signal?: AbortSignal): Promise<MetricDetail> {
    return metricDetailFromJson(await this.http.get(`semantic/metrics/${id}`, { signal }).json());
  }

  async create(input: MetricInput): Promise<Metric> {
    return new Metric(await this.http.post('semantic/metrics', { json: metricInputToJson(input) }).json());
  }

  async update(id: number, input: Partial<MetricInput>): Promise<Metric> {
    const { name: _name, ...changes } = input;
    return new Metric(await this.http.put(`semantic/metrics/${id}`, { json: metricInputToJson(changes) }).json());
  }

  async remove(id: number, force: boolean): Promise<void> {
    await this.http.delete(`semantic/metrics/${id}`, { searchParams: { force } });
  }

  async certify(ids: number[]): Promise<Metric[]> {
    const json = asRecord(await this.http.post('semantic/metrics/certify', { json: { ids } }).json());
    return metricsFromJson(json['metrics']);
  }

  async discardPending(id: number): Promise<Metric> {
    return new Metric(await this.http.post(`semantic/metrics/${id}/discard_pending`).json());
  }

  async scan(): Promise<ScanReport> {
    return scanReportFromJson(await this.http.post('semantic/metrics/scan', { timeout: SCAN_TIMEOUT_MS }).json());
  }

  async usage(id: number, signal?: AbortSignal): Promise<MetricUsage[]> {
    return asArray(await this.http.get(`semantic/metrics/${id}/usage`, { signal }).json()).map(metricUsageFromJson);
  }

  async ratiosUsing(id: number, signal?: AbortSignal): Promise<Metric[]> {
    return metricsFromJson(await this.http.get(`semantic/metrics/${id}/ratios`, { signal }).json());
  }

  async parseMeasure(dbName: string, tblName: string, expression: string, signal?: AbortSignal): Promise<MeasureExpr> {
    const body = { db_name: dbName, tbl_name: tblName, expression };
    const json = asRecord(await this.http.post('semantic/measures/parse', { json: body, signal }).json());
    const measure = measureExprOf(json['measure']);
    if (!measure) throw new ApiError('Cannot read the parsed formula', 500, ApiErrorReason.unknown);
    return measure;
  }

  async query({ metricIds, timeRange }: SemanticQueryRequest, signal?: AbortSignal): Promise<SemanticQueryResult> {
    // The server has no defaults for `dimensions` and `filters`, so they are always sent.
    const body = withoutUndefined({ metric_ids: metricIds, dimensions: [], filters: [], time_range: timeRangeToJson(timeRange) });
    return semanticQueryResultFromJson(await this.http.post('semantic/query', { json: body, signal }).json());
  }

  async preview({ definition, dimensions, timeRange }: SemanticPreviewRequest, signal?: AbortSignal): Promise<SemanticQueryResult> {
    const body = withoutUndefined({
      definition: definitionToJson(definition),
      dimensions: dimensions?.map(dimensionToJson),
      time_range: timeRangeToJson(timeRange)
    });
    return semanticQueryResultFromJson(await this.http.post('semantic/preview', { json: body, signal }).json());
  }
}
