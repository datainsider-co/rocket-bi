import { useCallback, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SchemaEditService } from '@/core/schema/SchemaEditService';
import type { TableSchema } from '@/core/schema/SchemaService';
import type { CodeEditorHandle } from '@/shared/code-editor/CodeEditor';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { sqlToRun, toRun, type QueryRun } from '@/shared/query-result/queryResult.utils';
import { useQueryRun } from '@/shared/query-result/useQueryRun';
import { queryLanguage } from './completions.utils';
import { ALL_FUNCTIONS, functionsOf } from './functionCatalog.utils';
import { updateViewQuery, type ViewQueryUpdate } from './updateViewQuery';
import { useFunctionCatalog } from './useFunctionCatalog';

interface UpdateTableQueryFormInput {
  table: TableSchema;
  /** The database's tables, suggested in the editor. */
  tables: readonly TableSchema[];
  onSaved: (update: ViewQueryUpdate) => void;
}

/**
 * The Update Table By Query dialog (v1 `UpdateTableByQueryModal`): the view's query to edit, run once on open and then
 * on Execute, and Update to replace it.
 */
export function useUpdateTableQueryForm({ table, tables, onSaved }: UpdateTableQueryFormInput, now: () => number = Date.now) {
  const edit = useDi(SchemaEditService);
  const [query, setQuery] = useState(table.query ?? '');
  // The time as the run's id: a dialog opened again runs again, instead of showing the last one's cached rows.
  const [run, setRun] = useState<QueryRun | undefined>(() => (table.query?.trim() ? toRun(now(), table.query, []) : undefined));
  const editor = useRef<CodeEditorHandle>(null);
  const catalog = useFunctionCatalog('sql');
  const language = useMemo(() => catalog && queryLanguage(table.dbName, tables, functionsOf(catalog, ALL_FUNCTIONS)), [catalog, table.dbName, tables]);
  const result = useQueryRun(run);
  const mutation = useMutation({ mutationFn: () => updateViewQuery(edit, table, query), onSuccess: onSaved });
  const { mutate } = mutation;

  const execute = useCallback(() => {
    const sql = sqlToRun(query, editor.current?.selectedText() ?? '');
    if (sql.trim() !== '') setRun(toRun(now(), sql, []));
  }, [query, now]);
  const insert = useCallback((text: string) => editor.current?.insertText(text), []);
  const submit = useCallback(() => mutate(), [mutate]);

  return {
    query,
    onChange: setQuery,
    /** The editor's suggestions; none while the data source's functions load. */
    language,
    editor,
    result,
    execute,
    insert,
    submit,
    saving: mutation.isPending,
    /** The server's message when the query was refused. */
    error: mutation.isError ? toErrorMessage(mutation.error) : undefined
  };
}

export type UpdateTableQueryForm = ReturnType<typeof useUpdateTableQueryForm>;
