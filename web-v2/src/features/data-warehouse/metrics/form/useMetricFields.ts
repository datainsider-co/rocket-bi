import { useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Control, type FieldPathByValue, type PathValue } from 'react-hook-form';
import type { JsonObject } from '@/core/json/json';
import type { MetricDetail } from '@/core/semantic/Metric';
import { metricNameOf } from '../metrics.utils';
import { editedDefinitionOf, formValuesOf, isUnsaved, type MetricFormValues } from './metricForm.utils';
import { metricFormSchema } from './metricFormSchema.utils';
import type { SaveErrorField } from './metricFormSave.utils';

/** The fields of the form and the changes that reach further than one field. */
export interface MetricFields {
  readonly control: Control<MetricFormValues>;
  readonly values: MetricFormValues;
  /** Something was typed that is not saved. */
  readonly unsaved: boolean;
  readonly onDisplayName: (displayName: string) => void;
  readonly onCode: (code: string) => void;
  readonly onDatabase: (dbName: string) => void;
  readonly onTable: (tblName: string) => void;
  readonly onFilters: (filters: JsonObject[]) => void;
  /** Puts the server's message under a field. */
  readonly onRefusedField: (field: SaveErrorField, message: string) => void;
  /** Calls `onValid` with the values when they follow the rules, else shows what is wrong. */
  readonly submit: (onValid: (values: MetricFormValues) => void) => void;
}

/** The state of the form, opened on `original` or empty. */
export function useMetricFields(original?: MetricDetail): MetricFields {
  const [initial] = useState(() => formValuesOf(original));
  const [resolver] = useState(() =>
    zodResolver(metricFormSchema({ code: !original, definition: !original || editedDefinitionOf(original) !== undefined }))
  );
  const form = useForm<MetricFormValues>({ resolver, defaultValues: initial });
  const values = useWatch({ control: form.control }) as MetricFormValues;
  const { isSubmitted } = form.formState;
  /** The code follows the display name until it is typed by hand; emptying it lets it follow again. */
  const isCodeTyped = useRef(false);

  function change<N extends FieldPathByValue<MetricFormValues, PathValue<MetricFormValues, N>>>(name: N, value: PathValue<MetricFormValues, N>) {
    form.setValue(name, value, { shouldDirty: true, shouldValidate: isSubmitted });
  }

  /** Filters and time field name columns of the table; the formula stays, the server checks it on the new one. */
  function leaveTable() {
    change('filters', []);
    change('timeField', '');
  }

  return {
    control: form.control,
    values,
    unsaved: isUnsaved(values, initial),
    onDisplayName: displayName => {
      change('displayName', displayName);
      if (!original && !isCodeTyped.current) change('name', metricNameOf(displayName));
    },
    onCode: code => {
      isCodeTyped.current = code !== '';
      change('name', code);
    },
    onDatabase: dbName => {
      change('dbName', dbName);
      change('tblName', '');
      leaveTable();
    },
    onTable: tblName => {
      change('tblName', tblName);
      leaveTable();
    },
    onFilters: filters => change('filters', filters),
    onRefusedField: (field, message) => form.setError(field, { type: 'server', message }, { shouldFocus: true }),
    submit: onValid => void form.handleSubmit(onValid)()
  };
}
