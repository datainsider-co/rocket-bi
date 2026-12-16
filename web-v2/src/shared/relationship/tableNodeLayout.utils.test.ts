import { Position } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { TABLE_LAYOUT_VARS, tableNodeHeight, tableNodeLayout, tableRowTop } from './tableNodeLayout.utils';

const col = (name: string) => ({ name, type: 'string' });

describe('tableNodeLayout', () => {
  it('sizes a table by its rows, under the database name and the header', () => {
    expect(tableNodeHeight(3)).toBe(190);
    expect(tableRowTop(0)).toBe(76);
    expect(tableRowTop(2)).toBe(152);
  });

  it('gives each row a handle that covers it', () => {
    expect(tableNodeLayout([col('id'), col('city')])).toEqual({
      measured: { width: 209, height: 152 },
      handles: [
        { id: 'id', type: 'source', position: Position.Left, x: 0, y: 76, width: 209, height: 38 },
        { id: 'city', type: 'source', position: Position.Left, x: 0, y: 114, width: 209, height: 38 }
      ]
    });
  });

  it('still has a size without rows', () => {
    expect(tableNodeLayout([])).toEqual({ measured: { width: 209, height: 76 }, handles: [] });
  });

  it('gives the CSS the same numbers', () => {
    expect(TABLE_LAYOUT_VARS).toEqual({ '--relationship-table-width': '209px', '--relationship-row-height': '38px' });
  });
});
