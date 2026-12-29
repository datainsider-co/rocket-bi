import type { HTMLAttributes } from 'react';
import { HeaderCell } from './HeaderCell';
import { TooltipCell } from './TooltipCell';

type CellProps = HTMLAttributes<HTMLTableCellElement>;

/** antd's cell components for the table, each cell with its tooltip; module level so they stay the same components. */
export const TABLE_COMPONENTS = {
  header: { cell: HeaderCell },
  body: { cell: (props: CellProps) => <TooltipCell tag="td" {...props} /> }
};
