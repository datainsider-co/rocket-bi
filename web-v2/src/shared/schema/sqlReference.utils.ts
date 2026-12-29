/** A column name as SQL reads it: names that are not plain words go in backticks (v1 `FormulaUtils.escape`). */
export function escapeIdentifier(name: string): string {
  return /^\w+$/.test(name) ? name : `\`${name}\``;
}

/** A table as SQL names it (v1 `FormulaUtils.toQuery`): `db.table`, with backticks where needed. */
export function tableReference(dbName: string, tableName: string): string {
  return `${escapeIdentifier(dbName)}.${escapeIdentifier(tableName)}`;
}

/** A column clicked in the tree, as v1 put it in: `table.column`. */
export function columnReference(tableName: string, columnName: string): string {
  return `${escapeIdentifier(tableName)}.${escapeIdentifier(columnName)}`;
}
