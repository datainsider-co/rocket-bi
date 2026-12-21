import { useCallback, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { EtlId, EtlJob } from '@/core/data-cook/EtlJob';
import type { PageLocation } from '@/shared/routing/leavesPage';
import { useUnsavedGuard } from '@/shared/routing/useUnsavedGuard';
import { useConfirm } from '@/shared/dialogs/ConfirmContext';
import { etlEditorPath, isEtlEditorPath } from '../dataCook.utils';
import { useEtlCanvas } from './canvas/useEtlCanvas';
import { useNodeMenu } from './canvas/useNodeMenu';
import { useEtlEditorState } from './draft/useEtlEditorState';
import { useOperatorDialog } from './operators/useOperatorDialog';
import { useEditorPreview } from './preview/useEditorPreview';
import { usePersistDialog } from './targets/usePersistDialog';
import { useSaveEtl } from './save/useSaveEtl';
import { useAddSource } from './source/useAddSource';

/**
 * The ETL editor (v1 `ManageEtlJob` + `ManageEtlOperator`): the draft, its canvas and preview, the operator dialogs,
 * Add Source, Save, the renames and the leave guard. `onCreated` tells the page the new ETL's id before the URL moves to it.
 */
export function useEtlEditor(initial: EtlJob, onCreated: (id: EtlId) => void) {
  const { draft, dirty, dispatch } = useEtlEditorState(initial);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const confirm = useConfirm();

  // The ETL's id, read by the guard as the URL moves: set before the navigation that follows a create.
  const idRef = useRef(initial.id);
  const stays = useCallback((next: PageLocation) => isEtlEditorPath(next.pathname, idRef.current), []);
  useUnsavedGuard(dirty, undefined, stays);

  /** The URL follows the ETL: its id once created, its name once saved. */
  const follow = useCallback(
    (etl: EtlJob) => {
      if (idRef.current !== etl.id) {
        idRef.current = etl.id;
        onCreated(etl.id);
      }
      const path = etlEditorPath(etl.id, etl.displayName);
      if (path !== pathname) void navigate(path, { replace: true });
    },
    [onCreated, pathname, navigate]
  );

  const source = useAddSource(draft, dispatch, follow);
  const saving = useSaveEtl(dispatch, follow);
  const [isSaveOpen, setSaveOpen] = useState(false);
  const preview = useEditorPreview(draft);
  const operator = useOperatorDialog(draft, dispatch, preview.tables, preview.show);
  const persist = usePersistDialog(draft, dispatch);
  const menu = useNodeMenu(draft, dispatch, { operator: operator.open, persist: persist.open });
  const canvas = useEtlCanvas(draft, dispatch, menu.onMenu, preview.canvas);
  const [isRenaming, setRenaming] = useState(false);

  return {
    draft,
    canvas,
    preview: preview.panel,
    previews: preview.tables,
    operator,
    persist,
    source,
    menu,
    edit: {
      dirty,
      // v1: Save whenever there is something to save; the dialog edits the schedule and the run modes too.
      canSave: dirty || draft.graph.operators.size > 0,
      saving: saving.isSaving,
      onSave: useCallback(() => {
        saving.reset();
        setSaveOpen(true);
      }, [saving]),
      // The Relationship editor's words.
      onDiscard: useCallback(
        () =>
          confirm({
            title: 'Discard changes',
            message: 'Are you sure you want to discard the changes you made?',
            okText: 'Discard',
            onOk: () => dispatch({ type: 'discard' })
          }),
        [confirm, dispatch]
      )
    },
    saveDialog: {
      isOpen: isSaveOpen,
      saving: saving.isSaving,
      error: saving.error,
      close: useCallback(() => setSaveOpen(false), []),
      submit: useCallback((etl: EtlJob) => saving.save(etl, () => setSaveOpen(false)), [saving])
    },
    rename: {
      isOpen: isRenaming,
      open: useCallback(() => setRenaming(true), []),
      close: useCallback(() => setRenaming(false), []),
      submit: useCallback(
        (displayName: string) => {
          dispatch({ type: 'rename', displayName });
          setRenaming(false);
        },
        [dispatch]
      )
    }
  };
}
