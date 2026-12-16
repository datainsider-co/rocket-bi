import { Handle, Position } from '@xyflow/react';
import { NO_NAME, TABLE_DRAG_HANDLE_CLASS, type TableNodeData } from './relationshipGraph.utils';
import { tableNodeHeight, tableRowTop } from './tableNodeLayout.utils';

type TableOutlineViewProps = Pick<TableNodeData, 'table' | 'columns' | 'related'>;

/**
 * A table when the canvas is zoomed out: a box as large as the detailed table with only the name, moved by dragging it
 * anywhere. React Flow reads the handles of a table that comes on screen from the page, and a line whose handle is
 * missing is not drawn, so each joined column keeps its handle, unseen, where its row is. Joining columns needs zooming
 * back in.
 */
export function TableOutlineView({ table, columns, related }: TableOutlineViewProps) {
  return (
    <div className={`relationship-table relationship-table--outline ${TABLE_DRAG_HANDLE_CLASS}`} style={{ height: tableNodeHeight(columns.length) }}>
      <div className="relationship-table__outline" title={table.tblName}>
        {table.tblName || NO_NAME}
      </div>
      {columns.map(
        (column, index) =>
          related.has(column.name) && (
            <div key={column.name} className="relationship-table__outline-row" style={{ top: tableRowTop(index) }}>
              <Handle id={column.name} type="source" position={Position.Left} isConnectable={false} className="relationship-table__handle" />
            </div>
          )
      )}
    </div>
  );
}
