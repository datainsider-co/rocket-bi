import { useState } from 'react';
import { Button, Typography } from 'antd';
import type { Control } from 'react-hook-form';
import type { JsonObject } from '@/core/json/json';
import type { TableSchema } from '@/core/schema/SchemaService';
import { filterText } from '../metricFilterText.utils';
import { CheckedField } from './CheckedField';
import type { MetricFormValues } from './metricForm.utils';
import { MetricFilterModal } from './MetricFilterModal';

interface MetricFilterFieldProps {
  control: Control<MetricFormValues>;
  dbName: string;
  tblName: string;
  /** None while it is not picked, not loaded or gone: the filters are then only described. */
  table?: TableSchema;
  onChange: (filters: JsonObject[]) => void;
}

/** The rows the metric counts, in words, edited in a dialog. Clearing them is here: the dialog can't apply none. */
export function MetricFilterField({ control, dbName, tblName, table, onChange }: MetricFilterFieldProps) {
  const [isOpen, setOpen] = useState(false);
  const described = table ?? { dbName, name: tblName, columns: [] };
  return (
    <CheckedField
      control={control}
      name="filters"
      label="Filters"
      render={({ value: filters }) => (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Typography.Text type={filters.length === 0 ? 'secondary' : undefined} className="min-w-0 break-words">
            {filters.length === 0 ? 'Every row counts' : filterText(filters, described)}
          </Typography.Text>
          <Button size="small" disabled={!table} onClick={() => setOpen(true)}>
            {filters.length === 0 ? 'Add filter' : 'Edit filters'}
          </Button>
          {filters.length > 0 && (
            <Button size="small" type="link" danger className="px-0" onClick={() => onChange([])}>
              Clear filters
            </Button>
          )}
          {isOpen && table && (
            <MetricFilterModal
              table={table}
              filters={filters}
              onApply={next => {
                onChange(next);
                setOpen(false);
              }}
              onCancel={() => setOpen(false)}
            />
          )}
        </div>
      )}
    />
  );
}
