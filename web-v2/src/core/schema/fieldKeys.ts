import { asRecord, asString } from '@/core/json/json';

/** What a field refers to, read from the server's JSON (`db_name`) or from viz options (`dbName`). */
function partsOf(field: unknown, names: readonly string[]): string[] {
  const record = asRecord(field);
  return names.map(name => asString(record[`${name}_name`] ?? record[`${name}Name`])).filter(part => part !== '');
}

/** `database.table` of a field, or the name of its ad hoc view; empty when it has neither. */
export function tableKeyOf(field: unknown): string {
  return partsOf(field, ['db', 'tbl', 'view']).join('.');
}

/** `database.table.column` of a field; empty when it names no column. */
export function fieldKeyOf(field: unknown): string {
  const [column] = partsOf(field, ['field']);
  return column ? [tableKeyOf(field), column].filter(part => part !== '').join('.') : '';
}

export function isSameField(first: unknown, second: unknown): boolean {
  const key = fieldKeyOf(first);
  return key !== '' && key === fieldKeyOf(second);
}
