import { Select } from 'antd';
import { AGGREGATIONS } from '@/core/semantic/MetricDefinition';
import { FormField } from '@/shared/form/FormField';
import { BaseTableFields } from './BaseTableFields';
import { timeFieldOptions, timeFieldProblem } from './baseTable.utils';
import { CheckedField } from './CheckedField';
import { formulaHelp, type MeasureCheck } from './formula.utils';
import { FormulaInput } from './FormulaInput';
import { MetricFilterField } from './MetricFilterField';
import { RetryMessage } from './RetryMessage';
import type { BaseTable } from './useBaseTable';
import type { MetricFields } from './useMetricFields';

const AGGREGATION_OPTIONS = AGGREGATIONS.map(value => ({ value, label: value.replace('_', ' ') }));

interface SimpleDefinitionFieldsProps {
  fields: MetricFields;
  check: MeasureCheck;
  baseTable: BaseTable;
}

/** An aggregated formula over one table, its filters and the column periods are read from. */
export function SimpleDefinitionFields({ fields, check, baseTable }: SimpleDefinitionFieldsProps) {
  const { control, values, onFilters } = fields;
  const { table } = baseTable;
  const { placeholder, hint } = formulaHelp(values.aggregation);
  return (
    <>
      <BaseTableFields fields={fields} baseTable={baseTable} />
      <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-[180px_1fr]">
        <FormField
          control={control}
          name="aggregation"
          label="Aggregation"
          render={field => <Select {...field} options={AGGREGATION_OPTIONS} />}
        />
        <CheckedField
          control={control}
          name="formula"
          label="Formula"
          required
          notes={{
            problem: check.error && <RetryMessage message={check.error} onRetry={check.retry} />,
            // In the hint's place, so that nothing moves while typing.
            hint: check.checking ? 'Checking the formula…' : hint
          }}
          render={({ id, value, onChange, onBlur }) => (
            <FormulaInput
              id={id}
              value={value}
              columns={(table?.columns ?? []).map(column => column.name)}
              placeholder={placeholder}
              onChange={onChange}
              onBlur={onBlur}
            />
          )}
        />
      </div>
      <MetricFilterField control={control} dbName={values.dbName} tblName={values.tblName} table={table} onChange={onFilters} />
      <CheckedField
        control={control}
        name="timeField"
        label="Time field"
        notes={{
          warning: timeFieldProblem(table, values.timeField),
          hint: 'The date each row counts for. Without one the metric has no values per month or other period.'
        }}
        render={({ value, onChange, ...field }) => (
          <Select
            {...field}
            allowClear
            placeholder="No time field"
            disabled={values.tblName === ''}
            options={timeFieldOptions(table, value)}
            value={value || undefined}
            onChange={(next: string | undefined) => onChange(next ?? '')}
          />
        )}
      />
    </>
  );
}
