import { useState, type HTMLAttributes } from 'react';
import { ColumnResizer, type ColumnResizerProps } from './ColumnResizer';
import type { ColumnWidths } from './useColumnWidths';
import { TooltipCell } from './TooltipCell';

interface HeaderCellProps extends HTMLAttributes<HTMLTableCellElement> {
  /** A leaf column's handle (`toColumns`). */
  resizer?: ColumnResizerProps;
}

/** A header with its tooltip, which stays closed while the column's edge is dragged, and its handle. */
export function HeaderCell({ resizer, children, ...props }: HeaderCellProps) {
  const [resizing, setResizing] = useState(false);
  const start = (widths: ColumnWidths) => {
    setResizing(true);
    resizer?.onStart(widths);
  };
  const end = () => {
    setResizing(false);
    resizer?.onEnd();
  };
  return (
    <TooltipCell tag="th" {...props} silent={resizing}>
      {children}
      {resizer && <ColumnResizer {...resizer} onStart={start} onEnd={end} />}
    </TooltipCell>
  );
}
