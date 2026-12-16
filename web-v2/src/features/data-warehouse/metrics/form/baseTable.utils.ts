import type { TableSchema } from '@/core/schema/SchemaService';
import { ColumnKind, columnKind } from '@/shared/schema/columnType.utils';

export interface SelectOption<T = string> {
  readonly value: T;
  readonly label: string;
}

/** The column names the server takes in a metric (`SqlIdentifiers`): it writes them into SQL unquoted. */
const COLUMN_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * The table with only the columns a metric can compute with and filter on: no measures, no calculated or nested
 * columns, no names with spaces or accents.
 */
export function plainTableOf({ expressionColumns: _measures, calculatedColumns: _calculated, columns, ...table }: TableSchema): TableSchema {
  return { ...table, columns: columns.filter(column => !column.nestedColumns && COLUMN_NAME.test(column.name)) };
}

/** The tables of a database by display name. */
export function tableOptions(tables: readonly TableSchema[] | undefined): SelectOption[] {
  return (tables ?? [])
    .map(table => ({ value: table.name, label: table.displayName || table.name }))
    .toSorted((a, b) => a.label.localeCompare(b.label));
}

/** The date columns of the table, and the one picked even when the table no longer has it. */
export function timeFieldOptions(table: TableSchema | undefined, picked: string): SelectOption[] {
  const options = (table?.columns ?? [])
    .filter(column => columnKind(column.type) === ColumnKind.Date)
    .map(column => ({ value: column.name, label: column.displayName }));
  const isListed = picked === '' || options.some(option => option.value === picked);
  return isListed ? options : [...options, { value: picked, label: picked }];
}

/** What is wrong with the time field picked; nothing while the table is not loaded. */
export function timeFieldProblem(table: TableSchema | undefined, picked: string): string | undefined {
  if (!table || picked === '') return undefined;
  const column = table.columns.find(item => item.name === picked);
  return column && columnKind(column.type) === ColumnKind.Date ? undefined : `${picked} is not a date column of this table (any more)`;
}
