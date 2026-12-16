import { useState } from 'react';
import { Alert } from 'antd';
import type { JsonObject } from '@/core/json/json';
import type { TableSchema } from '@/core/schema/SchemaService';
import { RlsFilterModalView } from '../../schema/rls/RlsFilterModalView';
import { useRlsFilter } from '../../schema/rls/useRlsFilter';
import { filterGroupsOfMetric, metricFiltersOf } from '../metricFilters.utils';
import { editLossMessage, filterProblem, METRIC_FILTER_CONDITIONS } from './metricFormFilters.utils';

interface MetricFilterModalProps {
  /** With only the columns a metric can be filtered on (`plainTableOf`). */
  table: TableSchema;
  /** The metric's filters when the editor opened. */
  filters: readonly JsonObject[];
  onApply: (filters: JsonObject[]) => void;
  onCancel: () => void;
}

/** Edits a metric's filters with the RLS filter editor; mount it per opening so it starts from the metric. */
export function MetricFilterModal({ table, filters, onApply, onCancel }: MetricFilterModalProps) {
  const [loss] = useState(() => editLossMessage(filters, table));
  const filter = useRlsFilter(filterGroupsOfMetric(filters), table);
  const [isRefused, setRefused] = useState(false);
  const edited = metricFiltersOf(filter.conditions);
  const shown = filter.groups.reduce((count, [, conditions]) => count + conditions.length, 0);
  const problem = filterProblem(edited, shown);

  return (
    <RlsFilterModalView
      title={`Filter ${table.displayName || table.name}`}
      filter={filter}
      conditions={METRIC_FILTER_CONDITIONS}
      notice={
        <>
          {loss && <Alert type="warning" showIcon title={loss} />}
          {isRefused && problem && <Alert type="error" showIcon title={problem} />}
        </>
      }
      onApply={() => (problem ? setRefused(true) : onApply(edited))}
      onCancel={onCancel}
    />
  );
}
