import { asRecord, isRecord, withoutUndefined, type JsonObject } from '@/core/json/json';

/**
 * How a metric is computed (backend `MeasureExpr` and `MetricDefinition`, unions picked by `class_name`). Reading a
 * kind this client does not know gives `undefined` for the whole definition, never a part of it: half a formula or a
 * dropped filter would show another number than the server computes.
 */

export const MEASURE_OPERATORS = ['+', '-', '*', '/'] as const;
export type MeasureOperator = (typeof MEASURE_OPERATORS)[number];

export const AGGREGATIONS = ['SUM', 'COUNT', 'COUNT_DISTINCT', 'AVG', 'MIN', 'MAX'] as const;
export type Aggregation = (typeof AGGREGATIONS)[number];

/** Arithmetic over the columns of one table. Only the server parses formulas, see `SemanticService.parseMeasure`. */
export type MeasureExpr =
  | { kind: 'column'; column: string }
  | { kind: 'number'; value: number }
  | { kind: 'binary'; op: MeasureOperator; left: MeasureExpr; right: MeasureExpr };

export interface SimpleDefinition {
  kind: 'simple';
  dbName: string;
  tblName: string;
  measure: MeasureExpr;
  aggregation: Aggregation;
  /** Backend `Condition`s, all of which must hold. Kept exactly as the server sent them. */
  filters: JsonObject[];
  /** Without one the metric can't be filtered by a time range. */
  timeField?: string;
}

/** One simple metric divided by another. */
export interface RatioDefinition {
  kind: 'ratio';
  numeratorId: number;
  denominatorId: number;
}

export type MetricDefinition = SimpleDefinition | RatioDefinition;

export function measureExprOf(value: unknown): MeasureExpr | undefined {
  const json = asRecord(value);
  switch (json['class_name']) {
    case 'column': {
      const column = json['column'];
      return typeof column === 'string' ? { kind: 'column', column } : undefined;
    }
    case 'number': {
      const number = json['value'];
      return typeof number === 'number' ? { kind: 'number', value: number } : undefined;
    }
    case 'binary': {
      const op = MEASURE_OPERATORS.find(item => item === json['op']);
      const left = measureExprOf(json['left']);
      const right = measureExprOf(json['right']);
      return op && left && right ? { kind: 'binary', op, left, right } : undefined;
    }
    default:
      return undefined;
  }
}

export function measureExprToJson(expr: MeasureExpr): JsonObject {
  switch (expr.kind) {
    case 'column':
      return { class_name: 'column', column: expr.column };
    case 'number':
      return { class_name: 'number', value: expr.value };
    case 'binary':
      return { class_name: 'binary', op: expr.op, left: measureExprToJson(expr.left), right: measureExprToJson(expr.right) };
  }
}

function filtersOf(value: unknown): JsonObject[] | undefined {
  const filters = value ?? [];
  return Array.isArray(filters) && filters.every(isRecord) ? filters : undefined;
}

function simpleDefinitionOf(json: JsonObject): SimpleDefinition | undefined {
  const dbName = json['db_name'];
  const tblName = json['tbl_name'];
  const timeField = json['time_field'];
  const measure = measureExprOf(json['measure']);
  const aggregation = AGGREGATIONS.find(item => item === json['aggregation']);
  const filters = filtersOf(json['filters']);
  if (typeof dbName !== 'string' || typeof tblName !== 'string' || !measure || !aggregation || !filters) return undefined;
  return {
    kind: 'simple',
    dbName,
    tblName,
    measure,
    aggregation,
    filters,
    timeField: typeof timeField === 'string' ? timeField : undefined
  };
}

function ratioDefinitionOf(json: JsonObject): RatioDefinition | undefined {
  const numeratorId = json['numerator_id'];
  const denominatorId = json['denominator_id'];
  return typeof numeratorId === 'number' && typeof denominatorId === 'number'
    ? { kind: 'ratio', numeratorId, denominatorId }
    : undefined;
}

export function definitionOf(value: unknown): MetricDefinition | undefined {
  const json = asRecord(value);
  switch (json['class_name']) {
    case 'simple':
      return simpleDefinitionOf(json);
    case 'ratio':
      return ratioDefinitionOf(json);
    default:
      return undefined;
  }
}

export function definitionToJson(definition: MetricDefinition): JsonObject {
  switch (definition.kind) {
    case 'simple':
      return withoutUndefined({
        class_name: 'simple',
        db_name: definition.dbName,
        tbl_name: definition.tblName,
        measure: measureExprToJson(definition.measure),
        aggregation: definition.aggregation,
        filters: definition.filters,
        time_field: definition.timeField
      });
    case 'ratio':
      return { class_name: 'ratio', numerator_id: definition.numeratorId, denominator_id: definition.denominatorId };
  }
}
