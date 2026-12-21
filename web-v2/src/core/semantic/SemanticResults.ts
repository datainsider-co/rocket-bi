import { asArray, asNumber, asRecord, asString } from '@/core/json/json';

/** A widget linked to a metric. */
export interface MetricUsage {
  dashboardId: number;
  dashboardName: string;
  widgetId: number;
  widgetName: string;
}

/** What a scan changed, as counts. */
export interface ScanReport {
  created: number;
  evidenceUpdated: number;
  broken: number;
  recovered: number;
  cardinalitiesInferred: number;
  skippedWidgets: number;
}

/**
 * Rows of dimension values followed by one value per metric, `null` where there is none. `headers` names the columns:
 * `<column>` or `<column>_<grain>` for a dimension, then each metric's name (`preview` for a previewed definition).
 */
export interface SemanticQueryResult {
  headers: string[];
  records: unknown[][];
}

export function metricUsageFromJson(value: unknown): MetricUsage {
  const json = asRecord(value);
  return {
    dashboardId: asNumber(json['dashboard_id']),
    dashboardName: asString(json['dashboard_name']),
    widgetId: asNumber(json['widget_id']),
    widgetName: asString(json['widget_name'])
  };
}

export function scanReportFromJson(value: unknown): ScanReport {
  const json = asRecord(value);
  return {
    created: asNumber(json['created']),
    evidenceUpdated: asNumber(json['evidence_updated']),
    broken: asNumber(json['broken']),
    recovered: asNumber(json['recovered']),
    cardinalitiesInferred: asNumber(json['cardinalities_inferred']),
    skippedWidgets: asNumber(json['skipped_widgets'])
  };
}

export function semanticQueryResultFromJson(value: unknown): SemanticQueryResult {
  const json = asRecord(value);
  return {
    headers: asArray(json['headers']).map(header => asString(header)),
    records: asArray(json['records']).map(asArray)
  };
}
