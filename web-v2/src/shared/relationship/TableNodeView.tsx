import { memo } from 'react';
import { Dropdown } from 'antd';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { ColumnTypeIcon } from '@/shared/schema/ColumnTypeIcon';
import { NO_NAME, TABLE_DRAG_HANDLE_CLASS, type TableNode } from './relationshipGraph.utils';
import { sameTableDrawing } from './tableNodes.utils';
import { TableOutlineView } from './TableOutlineView';
import { useZoomedOut } from './useZoomedOut';

/**
 * A table on the relationship canvas (v1 `TableSchemaItem`): the database name, the table header that moves it,
 * and one row per shown column. Each row is a handle, so dragging a row onto another table's row joins them. Its
 * menu expands the table, and removes it where tables can be removed (the global relationships). Its size and rows
 * are computed with the node (`tableNodeLayout`), so React Flow can place it before it is drawn; the stylesheet must
 * draw it at that size, because React Flow still measures it once it is on screen. Zoomed out, it is a
 * `TableOutlineView` of the same size.
 */
function TableNodeViewImpl({ id, data, isConnectable }: NodeProps<TableNode>) {
  const { table, columns, related, expanded, onToggleExpand, onRemove } = data;
  // Not part of `data`, which reaches React Flow one render after the zoom does: zooming out brings many tables on
  // screen at once, and each would be drawn in full first, then replaced by its outline.
  const zoomedOut = useZoomedOut();
  if (zoomedOut) return <TableOutlineView table={table} columns={columns} related={related} />;

  const items = [{ key: 'toggle', label: expanded ? 'Collapse' : 'Expand' }, ...(onRemove ? [{ key: 'remove', label: 'Remove', danger: true }] : [])];

  return (
    <div className="relationship-table">
      <div className={`relationship-table__db ${TABLE_DRAG_HANDLE_CLASS}`} title={table.dbName}>
        {table.dbName || NO_NAME}
      </div>
      <div className="relationship-table__card">
        <div className={`relationship-table__header ${TABLE_DRAG_HANDLE_CLASS}`}>
          <span className="truncate" title={table.tblName}>
            {table.tblName || NO_NAME}
          </span>
          <Dropdown
            trigger={['click']}
            menu={{ items, onClick: ({ key }) => (key === 'remove' ? onRemove?.(id) : onToggleExpand(id)) }}
          >
            <button type="button" className="relationship-table__menu nodrag" aria-label={`Actions of ${table.tblName}`}>
              <i className="di-icon-three-dot" />
            </button>
          </Dropdown>
        </div>
        {columns.map(column => (
          <div
            key={column.name}
            className={`relationship-table__row${related.has(column.name) ? ' relationship-table__row--related' : ''}`}
          >
            <ColumnTypeIcon type={column.type} color="var(--relationship-accent)" />
            <span className="truncate" title={column.name}>
              {column.name}
            </span>
            <Handle
              id={column.name}
              type="source"
              position={Position.Left}
              isConnectable={isConnectable}
              className="relationship-table__handle"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export const TableNodeView = memo(TableNodeViewImpl, sameTableDrawing);
