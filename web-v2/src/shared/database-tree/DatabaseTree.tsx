import type { TreeHandlers, TreeSelection } from './databaseTree.utils';
import { DatabaseTreeView } from './DatabaseTreeView';
import { useDatabaseTree } from './useDatabaseTree';

interface DatabaseTreeProps {
  selection?: TreeSelection;
  handlers?: TreeHandlers;
  /** Offers Create Database (v1 `isDisableCreateMode` hid it). */
  canCreate?: boolean;
}

const NO_SELECTION: TreeSelection = {};
const NO_HANDLERS: TreeHandlers = {};

/** The database tree of the Schema, Query Editor and Relationship pages, Data Cook's Add Source and Update Table By Query. */
export function DatabaseTree({ selection = NO_SELECTION, handlers = NO_HANDLERS, canCreate = true }: DatabaseTreeProps) {
  const model = useDatabaseTree(selection, handlers);
  return <DatabaseTreeView model={model} selection={selection} handlers={handlers} canCreate={canCreate} />;
}
