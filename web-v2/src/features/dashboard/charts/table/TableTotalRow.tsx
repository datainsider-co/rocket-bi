import type { CSSProperties } from 'react';
import { Table } from 'antd';

/** One cell of the total row: the label under the row header, the total under each value column. */
export interface TotalCell {
  key: string;
  text: string;
  isLabel: boolean;
  /** The column's own colors and alignment, over the total row's. */
  style?: CSSProperties;
}

/** A pivot table's total row, a cell per leaf column. */
export interface TableTotals {
  cells: readonly TotalCell[];
}

const classNameOf = ({ isLabel, style }: TotalCell) =>
  `${isLabel ? 'flatten-table__total-label' : 'flatten-table__total-value'}${style ? ' flatten-table__total-styled' : ''}`;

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
                {cell.text}
              </div>
            ) : (
              cell.text
            )}
          </Table.Summary.Cell>
        ))}
      </Table.Summary.Row>
    </Table.Summary>
  );
}
