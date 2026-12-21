import type { ReactElement, ReactNode } from 'react';
import { Form } from 'antd';
import { Controller, type Control, type ControllerRenderProps, type FieldPath } from 'react-hook-form';
import type { MetricFormValues } from './metricForm.utils';

/** What is known of a field besides the rules of the form. */
export interface FieldNotes {
  readonly problem?: ReactNode;
  /** Like a problem, but nothing to fix before saving. */
  readonly warning?: ReactNode;
  /** Always shown, under the rest. */
  readonly hint?: ReactNode;
}

interface CheckedFieldProps<N extends FieldPath<MetricFormValues>> {
  control: Control<MetricFormValues>;
  name: N;
  label: string;
  required?: boolean;
  notes?: FieldNotes;
  render: (field: ControllerRenderProps<MetricFormValues, N> & { id: string }) => ReactElement;
}

/** `FormField` for a value that can be wrong for more reasons than its rule: gone from the schema, refused by the server. */
export function CheckedField<N extends FieldPath<MetricFormValues>>({ control, name, label, required, notes = {}, render }: CheckedFieldProps<N>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const problem = fieldState.error?.message ?? notes.problem;
        return (
          <Form.Item
            label={label}
            required={required}
            htmlFor={name}
            validateStatus={problem ? 'error' : notes.warning ? 'warning' : undefined}
            help={problem ?? notes.warning}
            extra={notes.hint}
          >
            {render({ ...field, id: name })}
          </Form.Item>
        );
      }}
    />
  );
}
