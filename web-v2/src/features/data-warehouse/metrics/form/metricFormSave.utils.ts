import { isEqual } from 'lodash-es';
import type { MetricDetail, MetricInput } from '@/core/semantic/Metric';
import type { MeasureExpr, MetricDefinition } from '@/core/semantic/MetricDefinition';
import { formulaText } from '../metrics.utils';
import type { MeasureCheck } from './formula.utils';
import { cleanSynonyms, editedDefinitionOf, formatOf, formValuesOf, targetsOf, type MetricFormValues } from './metricForm.utils';
import { sameFilters } from './metricFormFilters.utils';

/**
 * The definition the form describes, or `undefined` until it is complete. `measure` is what the server read from this
 * very formula on this very table.
 */
export function draftDefinition(values: MetricFormValues, measure?: MeasureExpr): MetricDefinition | undefined {
  if (values.type === 'ratio') {
    const { numeratorId, denominatorId } = values;
    return numeratorId === null || denominatorId === null ? undefined : { kind: 'ratio', numeratorId, denominatorId };
  }
  const { dbName, tblName, aggregation, filters, timeField } = values;
  if (!dbName || !tblName || !measure) return undefined;
  return { kind: 'simple', dbName, tblName, measure, aggregation, filters, timeField: timeField || undefined };
}

/** Whether a formula still computes `before`: the same text, or another one the server read the same way. */
function sameFormula(formula: string, measure: MeasureExpr | undefined, before: MeasureExpr): boolean {
  const text = formulaText(before);
  return formula.trim() === text || (measure !== undefined && formulaText(measure) === text);
}

/**
 * Whether the form computes something else than the metric it was opened on. By meaning, not by JSON: a definition sent
 * for nothing puts a certified metric up for approval again. A definition that can't be read is not in the form, so it
 * never changed.
 */
export function definitionChanged(values: MetricFormValues, measure: MeasureExpr | undefined, original: MetricDetail): boolean {
  const before = editedDefinitionOf(original);
  if (!before) return false;
  if (values.type !== before.kind) return true;
  if (before.kind === 'ratio') return values.numeratorId !== before.numeratorId || values.denominatorId !== before.denominatorId;
  return !(
    values.dbName === before.dbName &&
    values.tblName === before.tblName &&
    values.aggregation === before.aggregation &&
    values.timeField === (before.timeField ?? '') &&
    sameFormula(values.formula, measure, before.measure) &&
    sameFilters(values.filters, before.filters)
  );
}

/**
 * Whether Save has to wait for the formula: it is sent, and the server is still reading it or refused it. An edit that
 * leaves the definition alone can be saved even when its formula no longer reads.
 */
export function isSaveLocked(values: MetricFormValues, check: MeasureCheck, original?: MetricDetail): boolean {
  const isWaiting = check.checking || check.error !== undefined;
  return values.type === 'simple' && isWaiting && (!original || definitionChanged(values, check.measure, original));
}

/**
 * What the preview computes. While the formula is being read there is no definition, as the one before would pass for
 * the new one; `isChecking` then says that nothing else is missing.
 */
export function previewInputOf(values: MetricFormValues, check: MeasureCheck): { definition?: MetricDefinition; isChecking: boolean } {
  return { definition: draftDefinition(values, check.measure), isChecking: values.type === 'simple' && check.checking };
}

/** Everything but the code and the definition, which follow rules of their own. */
function infoOf(values: MetricFormValues) {
  return {
    displayName: values.displayName.trim(),
    description: values.description.trim(),
    synonyms: cleanSynonyms(values.synonyms),
    format: formatOf(values),
    direction: values.direction,
    targets: targetsOf(values.targets)
  };
}

/** `changes` is empty when the form says the same in other words. */
export type MetricSave = { kind: 'create'; input: MetricInput } | { kind: 'update'; id: number; changes: Partial<MetricInput> };

/**
 * What saving the form sends: a whole new metric, or only what changed in `original`. `undefined` when the definition
 * has to be sent but its formula is not read yet.
 */
export function saveOf(values: MetricFormValues, measure: MeasureExpr | undefined, original?: MetricDetail): MetricSave | undefined {
  const info = infoOf(values);
  const definition = draftDefinition(values, measure);
  if (!original) return definition && { kind: 'create', input: { name: values.name, ...info, definition } };

  const before = infoOf(formValuesOf(original));
  const changedInfo: Partial<MetricInput> = Object.fromEntries(
    Object.entries(info).filter(([key, value]) => !isEqual(value, before[key as keyof typeof before]))
  );
  const { id } = original.metric;
  if (!definitionChanged(values, measure, original)) return { kind: 'update', id, changes: changedInfo };
  return definition && { kind: 'update', id, changes: { ...changedInfo, definition } };
}

/** The fields a save error can be about. */
export type SaveErrorField = 'name' | 'numeratorId' | 'denominatorId' | 'tblName' | 'formula' | 'timeField' | 'filters';

const CODE_ERRORS: readonly [RegExp, SaveErrorField][] = [[/^(invalid metric name|metric '[^']*' already exists)/i, 'name']];
const RATIO_ERRORS: readonly [RegExp, SaveErrorField][] = [
  [/^numerator metric/i, 'numeratorId'],
  [/^denominator metric/i, 'denominatorId']
];
const SIMPLE_ERRORS: readonly [RegExp, SaveErrorField][] = [
  [/^(measure column|unsupported measure column|unsupported operator)/i, 'formula'],
  [/^unsupported time field/i, 'timeField'],
  [/^(filter on|filter must|unsupported filter)/i, 'filters'],
  [/^base table/i, 'tblName']
];

/** The field on screen that the server's refusal (`MetricValidator`, `MetricService`) is about, if it names one. */
export function saveErrorField(message: string, type: MetricFormValues['type'], creating: boolean): SaveErrorField | undefined {
  const patterns = [...(creating ? CODE_ERRORS : []), ...(type === 'ratio' ? RATIO_ERRORS : SIMPLE_ERRORS)];
  return patterns.find(([pattern]) => pattern.test(message))?.[1];
}
