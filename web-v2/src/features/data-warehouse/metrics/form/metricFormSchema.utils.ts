import { z } from 'zod';
import type { JsonObject } from '@/core/json/json';
import { DIRECTIONS } from '@/core/semantic/Metric';
import { AGGREGATIONS } from '@/core/semantic/MetricDefinition';
import { requiredError } from '@/shared/form/fieldErrors';
import { METRIC_NAME_PATTERN } from '../metrics.utils';
import type { MetricFormValues, TargetValues } from './metricForm.utils';

/** What of the form is saved, so what has to be right. */
export interface FormChecks {
  /** False when editing: the code is only shown. */
  readonly code: boolean;
  /** False for a definition this client can't read, which the form leaves alone. */
  readonly definition: boolean;
}

interface Problem {
  readonly path: (string | number)[];
  readonly message: string;
}

const CURRENCY_CODE = /^[A-Za-z]{3}$/;
const DAY_LENGTH = 'YYYY-MM-DD'.length;

const CODE_ERROR = 'Use lowercase letters, digits and _, starting with a letter (63 characters at most)';
const CURRENCY_ERROR = 'Use a 3-letter currency code, such as USD';

function problem(path: (string | number)[], message: string | undefined): Problem[] {
  return message ? [{ path, message }] : [];
}

function definitionProblems(values: MetricFormValues): Problem[] {
  if (values.type === 'ratio') {
    return [
      ...problem(['numeratorId'], values.numeratorId === null ? 'Numerator is required!' : undefined),
      ...problem(['denominatorId'], values.denominatorId === null ? 'Denominator is required!' : undefined)
    ];
  }
  return [
    ...problem(['dbName'], requiredError(values.dbName, 'Database')),
    ...problem(['tblName'], requiredError(values.tblName, 'Table')),
    ...problem(['formula'], requiredError(values.formula, 'Formula'))
  ];
}

function targetProblems({ value, validFrom, validTo }: TargetValues, index: number): Problem[] {
  const isBackwards = validFrom !== '' && validTo !== '' && validFrom.slice(0, DAY_LENGTH) > validTo.slice(0, DAY_LENGTH);
  return [
    ...problem(['targets', index, 'value'], value === null ? 'Value is required!' : undefined),
    ...problem(['targets', index, 'validTo'], isBackwards ? 'Must not be before From' : undefined)
  ];
}

/** The rules of the metric form. A formula the server refuses is not among them, see `useMeasureCheck`. */
export function metricFormSchema(checks: FormChecks) {
  return z
    .object({
      displayName: z.string(),
      name: z.string(),
      type: z.enum(['simple', 'ratio']),
      dbName: z.string(),
      tblName: z.string(),
      aggregation: z.enum(AGGREGATIONS),
      formula: z.string(),
      filters: z.array(z.custom<JsonObject>()),
      timeField: z.string(),
      numeratorId: z.number().nullable(),
      denominatorId: z.number().nullable(),
      format: z.enum(['number', 'percent', 'currency']),
      currencyCode: z.string(),
      direction: z.enum(DIRECTIONS),
      description: z.string(),
      synonyms: z.array(z.string()),
      targets: z.array(z.object({ grain: z.string(), value: z.number().nullable(), validFrom: z.string(), validTo: z.string() }))
    })
    .superRefine((values, ctx) => {
      const isCurrencyWrong = values.format === 'currency' && !CURRENCY_CODE.test(values.currencyCode.trim());
      const problems = [
        ...problem(['displayName'], requiredError(values.displayName, 'Display name')),
        ...problem(['name'], checks.code && !METRIC_NAME_PATTERN.test(values.name) ? CODE_ERROR : undefined),
        ...(checks.definition ? definitionProblems(values) : []),
        ...problem(['currencyCode'], isCurrencyWrong ? CURRENCY_ERROR : undefined),
        ...values.targets.flatMap(targetProblems)
      ];
      for (const { path, message } of problems) ctx.addIssue({ code: 'custom', path, message });
    });
}
