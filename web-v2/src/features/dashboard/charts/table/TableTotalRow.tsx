import type { CSSProperties } from 'react';
import { Table } from 'antd';
import { TableCellContent, type CellIcon } from './TableCellContent';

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

const classNameOf = ({ isLabel, style }: TotalCell) =>
  `${isLabel ? 'flatten-table__total-label' : 'flatten-table__total-value'}${style ? ' flatten-table__total-styled' : ''}`;

/** The text and its icon are one item, so that the cell's alignment moves them together. */
const contentOf = ({ text, icon }: TotalCell) =>
  icon ? (
    <span>
      <TableCellContent text={text} icon={icon} />
    </span>
  ) : (
    text
  );

/**
 * v1 pivot table's `tfoot`: the totals at the bottom of the table, kept in view while the rows scroll. antd's summary
 * cell takes no style, so a cell's own style goes on a box that fills it.
 */
export function TableTotalRow({ totals }: { totals: TableTotals }) {
  return (
    <Table.Summary>
      <Table.Summary.Row className="flatten-table__total">
        {totals.cells.map((cell, index) => (
          <Table.Summary.Cell key={cell.key} index={index} className={classNameOf(cell)}>
            {cell.style ? (
              <div className="flatten-table__total-fill" style={cell.style}>
                {contentOf(cell)}
              </div>
            ) : (
              contentOf(cell)
            )}
          </Table.Summary.Cell>
        ))}
      </Table.Summary.Row>
    </Table.Summary>
  );
}
