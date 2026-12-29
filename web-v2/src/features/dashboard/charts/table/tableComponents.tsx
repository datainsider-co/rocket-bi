import type { HTMLAttributes } from 'react';
import { ColumnResizer, type ColumnResizerProps } from './ColumnResizer';
import { TooltipCell } from './TooltipCell';

type CellProps = HTMLAttributes<HTMLTableCellElement>;

interface HeaderCellProps extends CellProps {
  /** A leaf column's handle (`toColumns`). */
  resizer?: ColumnResizerProps;
}

/** antd's cell components for the table, each cell with its tooltip; module level so they stay the same components. */
export const TABLE_COMPONENTS = {
  header: {
    cell: ({ resizer, children, ...props }: HeaderCellProps) => (
      <TooltipCell tag="th" {...props}>
        {children}
        {resizer && <ColumnResizer {...resizer} />}
      </TooltipCell>
    )
  },
  body: { cell: (props: CellProps) => <TooltipCell tag="td" {...props} /> }
};
