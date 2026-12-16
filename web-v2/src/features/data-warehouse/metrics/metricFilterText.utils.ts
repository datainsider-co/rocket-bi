import { asArray, asRecord, type JsonObject } from '@/core/json/json';
import type { TableSchema } from '@/core/schema/SchemaService';
import { describeFilter } from '../schema/rls/rlsFilter.utils';
import { filterGroupsOfMetric } from './metricFilters.utils';

/** One filter in words, whatever `and` / `or` it nests; `describeFilter` alone only counts what is nested in a group. */
function conditionText(filter: JsonObject, table: TableSchema): string {
  const className = filter['class_name'];
  if (className !== 'and' && className !== 'or') return describeFilter(filterGroupsOfMetric([filter]), table);
  const parts = asArray(filter['conditions']).map(asRecord);
  return parts
    .map(part => {
      const text = conditionText(part, table);
      const needsParentheses = className === 'and' && part['class_name'] === 'or' && parts.length > 1;
      return needsParentheses ? `(${text})` : text;
    })
    .filter(Boolean)
    .join(` ${className} `);
}

/** A metric's filters, all of which have to hold, in words; `''` without any. */
export function filterText(filters: readonly JsonObject[], table: TableSchema): string {
  return conditionText({ class_name: 'and', conditions: [...filters] }, table);
}
