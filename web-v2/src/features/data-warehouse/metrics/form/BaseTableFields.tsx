import { Select } from 'antd';
import { CheckedField } from './CheckedField';
import { RetryMessage } from './RetryMessage';
import type { BaseTable, SelectSource } from './useBaseTable';
import type { MetricFields } from './useMetricFields';

interface BaseTableFieldsProps {
  fields: MetricFields;
  baseTable: BaseTable;
}

const loadProblem = ({ error, retry }: SelectSource) => error && <RetryMessage message={error} onRetry={retry} />;
const SEARCH = { optionFilterProp: 'label' };

/** The table the metric is computed on: its database first. */
export function BaseTableFields({ fields, baseTable }: BaseTableFieldsProps) {
  const { control, values, onDatabase, onTable } = fields;
  const { databases, tables, isMissing } = baseTable;
  const missing = isMissing && `${values.tblName} is not in this database (any more)`;
  return (
    <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
      <CheckedField
        control={control}
        name="dbName"
        label="Database"
        required
        notes={{ problem: loadProblem(databases) }}
        render={({ value, ...field }) => (
          <Select
            {...field}
            showSearch={SEARCH}
            placeholder="Select a database"
            loading={databases.loading}
            options={[...databases.options]}
            value={value || undefined}
            onChange={onDatabase}
          />
        )}
      />
      <CheckedField
        control={control}
        name="tblName"
        label="Table"
        required
        notes={{ problem: loadProblem(tables) || missing || undefined }}
        render={({ value, ...field }) => (
          <Select
            {...field}
            showSearch={SEARCH}
            placeholder="Select a table"
            disabled={values.dbName === ''}
            loading={tables.loading}
            options={[...tables.options]}
            value={value || undefined}
            onChange={onTable}
          />
        )}
      />
    </div>
  );
}
