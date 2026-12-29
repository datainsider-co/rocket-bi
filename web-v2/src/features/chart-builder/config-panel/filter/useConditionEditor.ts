import { useMemo, useState } from 'react';
import type { ConditionData } from '@/core/chart-builder/ConditionData';
import type { ChartControl } from '@/core/chart-builder/chartControls';
import { FilterInput, inputOf, type FilterCondition } from '@/core/query/internalFilter';
import {
  canUseControl,
  conditionChoicesOf,
  draftOf,
  familyOfCondition,
  valueControlsOf,
  withDraftCondition,
  withDraftControl,
  type ValueMode
} from './conditionEditor.utils';
import { useColumnValues, type ColumnValuesSource } from './useColumnValues';

/** What a condition can draw on: the chart controls to take values from (none outside a dashboard), where its column is. */
export interface ConditionEditorContext extends ColumnValuesSource {
  readonly controls: readonly ChartControl[];
  /** The only conditions to offer, for a filter that can't hold them all (a metric's); every one by default. */
  readonly conditions?: readonly FilterCondition[] | undefined;
}

/**
 * The editor's draft of one condition (v1 `InternalFilterPopover`). The column's values are loaded only while a list
 * is typed in by hand. Mount it per opening so the draft starts from the condition.
 */
export function useConditionEditor(condition: ConditionData, context: ConditionEditorContext) {
  const { controls } = context;
  const family = familyOfCondition(condition);
  const valueControls = useMemo(() => valueControlsOf(controls), [controls]);
  const [draft, setDraft] = useState(() => {
    const stored = draftOf(condition);
    // The view then asks for values by hand, which Apply would save as those of the control that is gone.
    return stored.mode === 'control' && valueControls.length === 0 ? withDraftControl(stored, 'manual') : stored;
  });
  const input = inputOf(family, draft.condition);
  const columnValues = useColumnValues(condition, draft.mode === 'manual' && input === FilterInput.MultiSelect, context);

  return {
    draft,
    input,
    conditions: conditionChoicesOf(family, context.conditions),
    /** No mode switch without controls to pick, nor for a condition taking no values. */
    controls: canUseControl(family, draft.condition) ? valueControls : [],
    columnValues,
    onCondition: (next: FilterCondition) => setDraft(current => withDraftCondition(current, family, next)),
    onMode: (mode: ValueMode, controlId?: number) => setDraft(current => withDraftControl(current, mode, controlId)),
    onValues: (values: readonly string[]) => setDraft(current => ({ ...current, values }))
  };
}

export type ConditionEditorState = ReturnType<typeof useConditionEditor>;
