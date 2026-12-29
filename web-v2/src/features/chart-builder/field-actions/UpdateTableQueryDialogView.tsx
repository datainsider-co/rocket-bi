import type { ReactNode } from 'react';
import { CaretRightOutlined } from '@ant-design/icons';
import { Alert, Button, Skeleton, Typography } from 'antd';
import type { TableSchema } from '@/core/schema/SchemaService';
import { LazyCodeEditor } from '@/shared/code-editor/LazyCodeEditor';
import { HeaderDialog } from '@/shared/dialogs/HeaderDialog';
import { QueryResultView } from '@/shared/query-result/QueryResultView';
import type { UpdateTableQueryForm } from './useUpdateTableQueryForm';

interface UpdateTableQueryDialogViewProps {
  table: Pick<TableSchema, 'dbName' | 'name' | 'displayName'>;
  /** The database tree; a click in it puts a name in the query. */
  tree: ReactNode;
  form: UpdateTableQueryForm;
  onCancel: () => void;
}

const EDITOR_HEIGHT = 220;

/** The query of a view, to replace (v1 `UpdateTableByQueryModal`): the databases on the left, the SQL and its rows on the right. */
export function UpdateTableQueryDialogView({ table, tree, form, onCancel }: UpdateTableQueryDialogViewProps) {
  const isBlank = form.query.trim() === '';
  return (
    <HeaderDialog
      title={`${table.dbName} › ${table.displayName || table.name}`}
      actionName="Update"
      width={1200}
      grey
      disabled={isBlank}
      saving={form.saving}
      cancelWhileSaving
      maskClosable={false}
      keyboard={false}
      onSubmit={form.submit}
      onCancel={onCancel}
    >
      <div className="header-dialog__panel">
        <Typography.Paragraph type="secondary">The table takes the columns this query returns. Its measures and calculated fields are kept when the new query still has what they use.</Typography.Paragraph>
        <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="h-[200px] min-w-0 overflow-hidden rounded border border-solid border-black/10 md:h-[576px]" aria-label="Databases to pick from">
            {tree}
          </aside>
          <div className="flex min-w-0 flex-col gap-3">
            {form.language ? (
              <LazyCodeEditor
                value={form.query}
                onChange={form.onChange}
                languageId="di-sql"
                language={form.language}
                onRun={form.execute}
                handleRef={form.editor}
                lineNumbers
                placeholder="SELECT ..."
                ariaLabel="Query"
                height={EDITOR_HEIGHT}
              />
            ) : (
              <Skeleton.Node active style={{ width: '100%', height: EDITOR_HEIGHT }} />
            )}
            {form.error && <Alert type="error" showIcon title={form.error} />}
            <div>
              <Button icon={<CaretRightOutlined />} onClick={form.execute} disabled={isBlank}>
                Execute
              </Button>
            </div>
            <section className="flex h-[300px] min-h-0 flex-col overflow-auto rounded border border-solid border-black/10" aria-label="Result">
              <QueryResultView result={form.result} />
            </section>
          </div>
        </div>
      </div>
    </HeaderDialog>
  );
}
