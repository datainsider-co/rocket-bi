import { isEqual } from 'lodash-es';
import { pendingDefinitionOf, runningDefinitionOf, type Direction, type MetricDetail, type MetricTarget } from '@/core/semantic/Metric';
import type { Aggregation, MetricDefinition } from '@/core/semantic/MetricDefinition';
import type { JsonObject } from '@/core/json/json';
import { formulaText, parseFormat, type MetricFormat } from '../metrics.utils';
import { filtersKey } from './metricFormFilters.utils';

/** A row of the targets; an empty date is none. */
export interface TargetValues {
  grain: string;
  /** None until one is typed. */
  value: number | null;
  /** `YYYY-MM-DD`. */
  validFrom: string;
  validTo: string;
}

/**
 * What the form holds. Both types of definition at once, so what was typed for one is still there after a look at the
 * other. A field without a value is `''` or `null`, never `undefined`, which react-hook-form reads as its default.
 */
export interface MetricFormValues {
  displayName: string;
  /** The code other things refer to; fixed once created. */
  name: string;
  type: MetricDefinition['kind'];
  dbName: string;
  tblName: string;
  aggregation: Aggregation;
  /** As typed; only the server reads it (`useMeasureCheck`). */
  formula: string;
  /** Backend conditions that all have to hold, as in `SimpleDefinition`. */
  filters: JsonObject[];
  timeField: string;
  numeratorId: number | null;
  denominatorId: number | null;
  format: MetricFormat['kind'];
  /** Of the currency format only. */
  currencyCode: string;
  direction: Direction;
  description: string;
  synonyms: string[];
  targets: TargetValues[];
}

const NEW_METRIC: MetricFormValues = {
  displayName: '',
  name: '',
  type: 'simple',
  dbName: '',
  tblName: '',
  aggregation: 'SUM',
  formula: '',
  filters: [],
  timeField: '',
  numeratorId: null,
  denominatorId: null,
  format: 'number',
  currencyCode: 'USD',
  direction: 'neutral',
  description: '',
  synonyms: [],
  targets: []
};

/**
 * The definition an edit starts from and is compared with: the pending version when there is one, else the one that
 * runs. `undefined` when this client can't read it; the running one does not stand in for an unreadable pending one,
 * as saving would then replace it.
 */
export function editedDefinitionOf(detail: MetricDetail): MetricDefinition | undefined {
  return detail.metric.pendingVersionId === undefined ? runningDefinitionOf(detail) : pendingDefinitionOf(detail);
}

function definitionValuesOf(definition: MetricDefinition | undefined): Partial<MetricFormValues> {
  if (!definition) return {};
  if (definition.kind === 'ratio') {
    return { type: 'ratio', numeratorId: definition.numeratorId, denominatorId: definition.denominatorId };
  }
  return {
    type: 'simple',
    dbName: definition.dbName,
    tblName: definition.tblName,
    aggregation: definition.aggregation,
    formula: formulaText(definition.measure),
    filters: definition.filters,
    timeField: definition.timeField ?? ''
  };
}

function formatValuesOf(stored: string | undefined): Pick<MetricFormValues, 'format' | 'currencyCode'> {
  const format = parseFormat(stored);
  return { format: format.kind, currencyCode: format.kind === 'currency' ? format.code.toUpperCase() : NEW_METRIC.currencyCode };
}

/** What the form opens with: a metric to edit, or an empty one. */
export function formValuesOf(detail?: MetricDetail): MetricFormValues {
  if (!detail) return NEW_METRIC;
  const { metric } = detail;
  return {
    ...NEW_METRIC,
    displayName: metric.displayName,
    name: metric.name,
    direction: metric.direction,
    description: metric.description,
    synonyms: metric.synonyms,
    targets: metric.targets.map(({ grain, value, validFrom = '', validTo = '' }) => ({ grain, value, validFrom, validTo })),
    ...formatValuesOf(metric.format),
    ...definitionValuesOf(editedDefinitionOf(detail))
  };
}

/** `Metric.format` as the form says it. Never empty: the server can't clear a format, only replace it. */
export function formatOf({ format, currencyCode }: Pick<MetricFormValues, 'format' | 'currencyCode'>): string {
  return format === 'currency' ? `currency:${currencyCode.trim().toUpperCase()}` : format;
}

/** The other names without blanks and repeats. */
export function cleanSynonyms(synonyms: readonly string[]): string[] {
  return [...new Set(synonyms.map(synonym => synonym.trim()).filter(synonym => synonym !== ''))];
}

/** The rows as targets; one without a value, which the schema refuses, is left out. */
export function targetsOf(rows: readonly TargetValues[]): MetricTarget[] {
  return rows.flatMap(({ grain, value, validFrom, validTo }) =>
    value === null ? [] : [{ grain, value, ...(validFrom && { validFrom }), ...(validTo && { validTo }) }]
  );
}

/** The values with everything that makes no difference taken out. */
function comparable(values: MetricFormValues) {
  return {
    ...values,
    displayName: values.displayName.trim(),
    description: values.description.trim(),
    formula: values.formula.trim(),
    filters: filtersKey(values.filters)
  };
}

/** Whether leaving would lose something typed since the form opened with `initial`. */
export function isUnsaved(values: MetricFormValues, initial: MetricFormValues): boolean {
  return !isEqual(comparable(values), comparable(initial));
}
