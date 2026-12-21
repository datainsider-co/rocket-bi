import { Position, type NodeHandle } from '@xyflow/react';
import type { CSSProperties } from 'react';
import type { RelationshipColumn } from './relationship.utils';

/** Width of a table node; lines leave and enter at its sides. */
export const TABLE_NODE_WIDTH = 209;
export const TABLE_ROW_HEIGHT = 38;

/** The database label and the table title sit above the column rows, one row high each. */
const HEADER_HEIGHT = 2 * TABLE_ROW_HEIGHT;

/** Handed to `<ReactFlow style>` so the stylesheet draws the table at the size this module computes. */
export const TABLE_LAYOUT_VARS: CSSProperties = {
  '--relationship-table-width': `${TABLE_NODE_WIDTH}px`,
  '--relationship-row-height': `${TABLE_ROW_HEIGHT}px`
} as CSSProperties;

export interface TableNodeLayout {
  readonly measured: { width: number; height: number };
  readonly handles: NodeHandle[];
}

export function tableRowTop(index: number): number {
  return HEADER_HEIGHT + index * TABLE_ROW_HEIGHT;
}

export function tableNodeHeight(rowCount: number): number {
  return tableRowTop(rowCount);
}

/**
 * Size and per-row handles of a table, known without drawing it, so React Flow need not render the table to measure it.
 * Each handle covers its whole row.
 */
export function tableNodeLayout(columns: readonly RelationshipColumn[]): TableNodeLayout {
  return {
    measured: { width: TABLE_NODE_WIDTH, height: tableNodeHeight(columns.length) },
    handles: columns.map((column, index) => ({
      id: column.name,
      type: 'source',
      position: Position.Left,
      x: 0,
      y: tableRowTop(index),
      width: TABLE_NODE_WIDTH,
      height: TABLE_ROW_HEIGHT
    }))
  };
}
