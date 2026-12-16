import type { NodeProps } from '@xyflow/react';
import type { Connections } from './relationship.utils';
import { relatedColumns, visibleColumns, type TableBaseNode, type TableNode, type TableNodeData } from './relationshipGraph.utils';
import { tableNodeLayout, type TableNodeLayout } from './tableNodeLayout.utils';

export interface TableNodeActions {
  readonly onToggleExpand: (tableId: string) => void;
  readonly onRemove: ((tableId: string) => void) | undefined;
}

export interface TableNodesInput {
  readonly nodes: readonly TableBaseNode[];
  readonly connections: Connections;
  readonly expanded: ReadonlySet<string>;
  /** Zoomed out: draw only the names. */
  readonly outline: boolean;
}

/** What the view reads of a node; React Flow also passes props such as its position that the view ignores. */
export type DrawnTable = Pick<NodeProps<TableNode>, 'id' | 'data' | 'isConnectable'>;

/** A table is drawn again only when it, or whether it can be joined, changes. */
export function sameTableDrawing(a: DrawnTable, b: DrawnTable): boolean {
  return a.id === b.id && a.data === b.data && a.isConnectable === b.isConnectable;
}

const NO_COLUMNS: ReadonlySet<string> = new Set();

/** What was built for a table last time: the node, the base node it came from, and what it draws. */
interface Built {
  readonly base: TableBaseNode;
  readonly drawn: Drawn;
  readonly node: TableNode;
}

type Drawn = { readonly data: TableNodeData } & TableNodeLayout;

function sameColumns(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every(column => b.has(column));
}

function drawTable(
  base: TableBaseNode,
  related: ReadonlySet<string>,
  expanded: boolean,
  outline: boolean,
  actions: TableNodeActions
): Drawn {
  const columns = visibleColumns(base.data.table.columns, related, expanded);
  return { data: { ...base.data, columns, related, expanded, outline, ...actions }, ...tableNodeLayout(columns) };
}

/**
 * Adds what each table draws, its size and its rows to the nodes React Flow holds. It remembers the last result per
 * table, so a table that did not change keeps its node object and React Flow redraws only the ones that did.
 */
export function createTableNodeBuilder(actions: TableNodeActions): (input: TableNodesInput) => TableNode[] {
  let previous = new Map<string, Built>();

  return ({ nodes, connections, expanded, outline }) => {
    const related = relatedColumns(connections);
    // Replaced whole on every call, so a removed table is forgotten and comes back from what it is now.
    const next = new Map<string, Built>();

    const result = nodes.map(base => {
      const isExpanded = expanded.has(base.id);
      const tableRelated = related.get(base.id) ?? NO_COLUMNS;
      const last = previous.get(base.id);
      // A table needs a new node when `outline` changes, though its size and handles stay the same. React Flow reads the
      // handles of a table that comes on screen from the page, where an outline has only those of its joined columns,
      // and goes back to the computed ones only for a new node object.
      const unchanged =
        last !== undefined &&
        last.drawn.data.table === base.data.table &&
        last.drawn.data.expanded === isExpanded &&
        last.drawn.data.outline === outline &&
        sameColumns(last.drawn.data.related, tableRelated);

      if (unchanged && last.base === base) {
        next.set(base.id, last);
        return last.node;
      }

      const drawn = unchanged ? last.drawn : drawTable(base, tableRelated, isExpanded, outline, actions);
      // The computed size and rows win over any `measured` React Flow wrote on the base node.
      const node: TableNode = { ...base, ...drawn };
      next.set(base.id, { base, drawn, node });
      return node;
    });

    previous = next;
    return result;
  };
}
