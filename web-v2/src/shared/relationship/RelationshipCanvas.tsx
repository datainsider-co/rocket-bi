import { memo, useCallback, useState, type DragEvent, type MouseEvent } from 'react';
import { ConnectionMode, ReactFlow, type EdgeTypes, type NodeTypes } from '@xyflow/react';
import { MAX_ZOOM, MIN_ZOOM } from './canvasZoom.utils';
import { ConnectionMenu, type ConnectionMenuAnchor } from './ConnectionMenu';
import { RelationshipConnectionLine } from './RelationshipConnectionLine';
import { RelationshipEdgeView } from './RelationshipEdgeView';
import { RELATIONSHIP_EDGE_TYPE, TABLE_NODE_TYPE, TABLE_OUTLINE_NODE_TYPE, type RelationshipEdge } from './relationshipGraph.utils';
import { TableNodeView } from './TableNodeView';
import { TABLE_LAYOUT_VARS } from './tableNodeLayout.utils';
import { TableOutlineView } from './TableOutlineView';
import type { RelationshipEditorState } from './useRelationshipEditor';

const nodeTypes: NodeTypes = { [TABLE_NODE_TYPE]: TableNodeView, [TABLE_OUTLINE_NODE_TYPE]: TableOutlineView };
const edgeTypes: EdgeTypes = { [RELATIONSHIP_EDGE_TYPE]: RelationshipEdgeView };
const DEFAULT_VIEWPORT = { x: 0, y: 0, zoom: 1 };

export type CanvasGraph = Pick<
  RelationshipEditorState,
  'nodes' | 'edges' | 'onNodesChange' | 'isValidConnection' | 'connect' | 'removeConnection'
>;

/** Something dragged from outside can be dropped on the canvas (a table of the database tree). */
export interface CanvasDrop {
  readonly onDragOver: (event: DragEvent) => void;
  readonly onDrop: (event: DragEvent) => void;
}

interface RelationshipCanvasProps {
  graph: CanvasGraph;
  editable: boolean;
  drop?: CanvasDrop | undefined;
  /** Shown over an empty canvas. */
  emptyHint?: string | undefined;
}

/**
 * The tables and their joins. Dragging a table's header moves it, dragging a column onto another table's column
 * joins them (edit mode), the wheel zooms and dragging the background pans, like v1's Konva stage. Zoomed out, a table
 * is a box with only its name and moves when dragged anywhere.
 */
export const RelationshipCanvas = memo(function RelationshipCanvas({ graph, editable, drop, emptyHint }: RelationshipCanvasProps) {
  const [menu, setMenu] = useState<ConnectionMenuAnchor | null>(null);

  // Stable, or every edge renders again each time a table is dragged.
  const openMenu = useCallback(
    (event: MouseEvent, edge: RelationshipEdge) => {
      if (!editable) return;
      const bounds = event.currentTarget.closest('.react-flow')?.getBoundingClientRect();
      setMenu({ key: edge.id, x: event.clientX - (bounds?.left ?? 0), y: event.clientY - (bounds?.top ?? 0) });
    },
    [editable]
  );
  const closeMenu = useCallback(() => setMenu(null), []);

  return (
    <div className="relative min-h-0 flex-1" onDragOver={drop?.onDragOver} onDrop={drop?.onDrop}>
      {emptyHint && graph.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center p-4 text-center text-black/45">{emptyHint}</div>
      )}
      <ReactFlow
        nodes={graph.nodes}
        edges={graph.edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        style={TABLE_LAYOUT_VARS}
        onNodesChange={graph.onNodesChange}
        onConnect={graph.connect}
        isValidConnection={graph.isValidConnection}
        onEdgeClick={openMenu}
        onPaneClick={closeMenu}
        onMoveStart={closeMenu}
        connectionMode={ConnectionMode.Loose}
        connectionLineComponent={RelationshipConnectionLine}
        nodesConnectable={editable}
        elementsSelectable={false}
        edgesFocusable={false}
        edgesReconnectable={false}
        onlyRenderVisibleElements
        deleteKeyCode={null}
        zoomOnDoubleClick={false}
        defaultViewport={DEFAULT_VIEWPORT}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        className={editable ? 'relationship-canvas relationship-canvas--editable' : 'relationship-canvas'}
      />
      <ConnectionMenu anchor={menu} onRemove={graph.removeConnection} onClose={closeMenu} />
    </div>
  );
});
