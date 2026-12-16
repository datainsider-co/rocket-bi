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
}

/** What the view reads of a node; React Flow also passes props such as its position that the view ignores. */
export type DrawnTable = Pick<NodeProps<TableNode>, 'id' | 'data' | 'isConnectable'>;

/** A table is drawn again only when it, or whether it can be joined, changes. */
export function sameTableDrawing(a: DrawnTable, b: DrawnTable): boolean {
  return a.id === b.id && a.data === b.data && a.isConnectable === b.isConnectable;
}

const NO_COLUMNS: ReadonlySet<string> = new Set();

/** What was built for a table last time, with what it was built from. */
interface Built {
  readonly table: TableBaseNode['data']['table'];
  readonly expanded: boolean;
  readonly related: ReadonlySet<string>;
  readonly base: TableBaseNode;
  readonly drawn: { readonly data: TableNodeData } & TableNodeLayout;
  readonly node: TableNode;
}

function sameColumns(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every(column => b.has(column));
}

/**
 * Adds what each table draws, its size and its rows to the nodes React Flow holds. It remembers the last result per
 * table, so a table that did not change keeps its node object and React Flow redraws only the ones that did.
 */
export function createTableNodeBuilder({ onToggleExpand, onRemove }: TableNodeActions): (input: TableNodesInput) => TableNode[] {
  let previous = new Map<string, Built>();

  return ({ nodes, connections, expanded }) => {
    const related = relatedColumns(connections);
    // Replaced whole on every call, so a removed table is forgotten and comes back from what it is now.
    const next = new Map<string, Built>();

    const result = nodes.map(base => {
      const isExpanded = expanded.has(base.id);
      const tableRelated = related.get(base.id) ?? NO_COLUMNS;
      const last = previous.get(base.id);
      const unchanged = last?.table === base.data.table && last.expanded === isExpanded && sameColumns(last.related, tableRelated);

      if (last && unchanged && last.base === base) {
        next.set(base.id, last);
        return last.node;
      }

      const drawn = unchanged
        ? last.drawn
        : (() => {
            const columns = visibleColumns(base.data.table.columns, tableRelated, isExpanded);
            const data: TableNodeData = { ...base.data, columns, related: tableRelated, expanded: isExpanded, onToggleExpand, onRemove };
            return { data, ...tableNodeLayout(columns) };
          })();
      // The computed size and rows win over any `measured` React Flow wrote on the base node.
      const node: TableNode = { ...base, ...drawn };
      next.set(base.id, { table: base.data.table, expanded: isExpanded, related: tableRelated, base, drawn, node });
      return node;
    });

    previous = next;
    return result;
  };
}
