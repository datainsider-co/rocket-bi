import { useMemo } from 'react';
import type { TableSchema } from '@/core/schema/SchemaService';
import { DatabaseTree } from '@/shared/database-tree/DatabaseTree';
import type { TreeHandlers } from '@/shared/database-tree/databaseTree.utils';
import { escapeIdentifier, tableReference } from '@/shared/schema/sqlReference.utils';
import { UpdateTableQueryDialogView } from './UpdateTableQueryDialogView';
import type { ViewQueryUpdate } from './updateViewQuery';
import { useUpdateTableQueryForm } from './useUpdateTableQueryForm';

interface UpdateTableQueryDialogProps {
  table: TableSchema;
  /** The database's tables, suggested in the editor. */
  tables: readonly TableSchema[];
  onSaved: (update: ViewQueryUpdate) => void;
  onCancel: () => void;
}

/** Replaces a view's query. Mount it per opening so it starts from the view's query. */
export function UpdateTableQueryDialog({ table, tables, onSaved, onCancel }: UpdateTableQueryDialogProps) {
  const form = useUpdateTableQueryForm({ table, tables, onSaved });
  const { insert } = form;
  const selection = useMemo(() => ({ dbName: table.dbName }), [table.dbName]);
  // A column goes in by its name alone, as v1 did here.
  const handlers = useMemo(
    (): TreeHandlers => ({
      onSelectTable: item => insert(tableReference(item.dbName, item.name)),
      onSelectColumn: (_table, column) => insert(escapeIdentifier(column.name))
    }),
    [insert]
  );
  return (
    <UpdateTableQueryDialogView table={table} tree={<DatabaseTree selection={selection} handlers={handlers} canCreate={false} />} form={form} onCancel={onCancel} />
  );
}
