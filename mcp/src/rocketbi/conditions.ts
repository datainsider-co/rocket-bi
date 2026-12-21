import type { JsonObject } from './types.ts';

export const FILTER_OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'not_in', 'between', 'is_null', 'not_null'] as const;
export type FilterOp = (typeof FILTER_OPS)[number];

/** A filter as the AI writes it: one column of a catalog table. */
export interface ToolFilter {
  /** "db.table" as list_metrics shows it */
  table: string;
  column: string;
  op: FilterOp;
  value?: string;
  values?: string[];
}

const SINGLE: Partial<Record<FilterOp, string>> = {
  eq: 'equal',
  neq: 'not_equal',
  gt: 'greater_than',
  gte: 'greater_than_or_equal',
  lt: 'less_than',
  lte: 'less_than_or_equal'
};

/** `table` is split at its first dot: database names hold no dot. */
export function tableField(table: string, column: string, columnType: string): JsonObject {
  const dot = table.indexOf('.');
  return {
    class_name: 'table_field',
    db_name: table.slice(0, dot),
    tbl_name: table.slice(dot + 1),
    field_name: column,
    field_type: columnType
  };
}

/** The server `Condition` JSON of a filter; throws when the op is missing the value(s) it needs. */
export function toCondition(f: ToolFilter, columnType: string): JsonObject {
  const field = tableField(f.table, f.column, columnType);
  const missing = (what: string) => new Error(`filter on ${f.table}.${f.column} with op '${f.op}' needs ${what}`);
  const single = SINGLE[f.op];
  if (single) {
    if (f.value === undefined) throw missing('a value');
    return { class_name: single, field, value: f.value };
  }
  switch (f.op) {
    case 'in':
    case 'not_in':
      if (!f.values?.length) throw missing('values');
      return { class_name: f.op, field, possible_values: f.values };
    case 'between': {
      const [min, max] = f.values ?? [];
      if (min === undefined || max === undefined || f.values?.length !== 2) throw missing('values with exactly two items [min, max]');
      return { class_name: 'between', field, min, max };
    }
    case 'is_null':
      return { class_name: 'null', field };
    case 'not_null':
      return { class_name: 'not_null', field };
    default:
      throw new Error(`unsupported filter op '${f.op}'`);
  }
}
