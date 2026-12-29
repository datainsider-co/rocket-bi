import type { CSSProperties } from 'react';
import { Table } from 'antd';
import { TableCellContent, type CellIcon } from './TableCellContent';
import { TooltipCell } from './TooltipCell';

/** How a column's total looks beyond the total row's style. */
export interface TotalLook {
  /** The column's own colors and alignment, over the total row's. */
  style?: CSSProperties;
  /** The icon of its conditional formatting. */
  icon?: CellIcon;
}

/** One cell of the total row: the label under the row header, the total under each value column. */
export interface TotalCell extends TotalLook {
  key: string;
  text: string;
  isLabel: boolean;
}

/** A pivot table's total row, a cell per leaf column. */
export interface TableTotals {
  cells: readonly TotalCell[];
}

/**
 * v1 pivot table's `tfoot`: the totals at the bottom of the table, kept in view while the rows scroll. antd's summary
 * cell takes no style and no title, so a box that fills it has the column's own style and the tooltip. In it the text
 * and its icon are one item: the cell's alignment moves them together, and a narrow column cuts them off.
 */
export function TableTotalRow({ totals }: { totals: TableTotals }) {
  return (
    <Table.Summary>
      <Table.Summary.Row className="flatten-table__total">
        {totals.cells.map(({ key, text, isLabel, style, icon }, index) => (
          <Table.Summary.Cell key={key} index={index} className={isLabel ? 'flatten-table__total-label' : 'flatten-table__total-value'}>
            <TooltipCell tag="div" className="flatten-table__total-fill" style={style} data-title={text}>
              <span className="flatten-table__total-text">{icon ? <TableCellContent text={text} icon={icon} /> : text}</span>
            </TooltipCell>
          </Table.Summary.Cell>
        ))}
      </Table.Summary.Row>
    </Table.Summary>
  );
}
