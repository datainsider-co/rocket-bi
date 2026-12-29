import { useState } from 'react';
import { hasConditionField, type ConditionData } from '@/core/chart-builder/ConditionData';

type Groups = readonly [groupId: number, conditions: readonly ConditionData[]][];

const unpickedIdsOf = (groups: Groups) => groups.flatMap(([, conditions]) => conditions.filter(condition => !hasConditionField(condition)).map(condition => condition.id));

/**
 * The condition whose field menu is open: one just dropped from a chart control is asked for its column at once (v1
 * `FilterDraggable.onAddConditionComplete`), one the chart was opened with only when the user asks. The drop reaches
 * the builder's state when the drag has ended, so the menu never opens during it.
 */
export function useFieldRequest(groups: Groups) {
  const unpicked = unpickedIdsOf(groups);
  const [known, setKnown] = useState<readonly number[]>(unpicked);
  const [asked, setAsked] = useState<number>();
  const added = unpicked.find(id => !known.includes(id));
  if (added !== undefined || known.length !== unpicked.length) {
    setKnown(unpicked);
    if (added !== undefined) setAsked(added);
  }
  return {
    isAsked: (id: number) => asked === id,
    onAskedChange: (id: number, open: boolean) => setAsked(current => (open ? id : current === id ? undefined : current))
  };
}
