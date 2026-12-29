import { useRef, type MouseEvent, type PointerEvent } from 'react';
import type { ColumnWidths } from './useColumnWidths';

export interface ColumnResize {
  /** A drag starts; with every column's width before it. */
  onStart: (widths: ColumnWidths) => void;
  onResize: (key: string, width: number) => void;
  /** The drag is over, however it ended; the column keeps its last width. */
  onEnd: () => void;
}

export interface ColumnResizerProps extends ColumnResize {
  columnKey: string;
}

/** How far the pointer goes before a press is a drag. */
const DRAG_THRESHOLD = 3;

interface Drag {
  readonly pointerId: number;
  readonly startX: number;
  readonly widths: ColumnWidths;
  /** Screen pixels per pixel of the table: a dashboard can be scaled down to fit. */
  readonly scale: number;
  moved: boolean;
}

/** The scale the table is drawn at, and the width of each column that has a handle. */
function measure(table: HTMLTableElement): Pick<Drag, 'scale' | 'widths'> {
  const scale = table.getBoundingClientRect().width / table.offsetWidth || 1;
  const widths = new Map<string, number>();
  for (const handle of table.querySelectorAll<HTMLElement>('[data-resizes]')) {
    const header = handle.closest('th');
    if (header) widths.set(handle.dataset['resizes'] ?? '', header.getBoundingClientRect().width / scale);
  }
  return { scale, widths };
}

/** Drops the click a browser sends right after the pointer goes up, which can land on the header and sort it. */
function dropNextClick() {
  const drop = (event: Event) => event.stopPropagation();
  window.addEventListener('click', drop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', drop, { capture: true }));
}

/** The handle on a header's right edge that drags its column's width (v1 `.resizer`), without sorting the column. */
export function ColumnResizer({ columnKey, onStart, onResize, onEnd }: ColumnResizerProps) {
  const drag = useRef<Drag>(null);

  const start = (event: PointerEvent<HTMLElement>) => {
    const table = event.currentTarget.closest('table');
    if (!table || !event.isPrimary || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, startX: event.clientX, moved: false, ...measure(table) };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const distance = event.clientX - current.startX;
    if (!current.moved) {
      if (Math.abs(distance) < DRAG_THRESHOLD) return;
      current.moved = true;
      onStart(current.widths);
    }
    onResize(columnKey, (current.widths.get(columnKey) ?? 0) + distance / current.scale);
  };
  const stop = () => {
    const moved = drag.current?.moved;
    drag.current = null;
    if (moved) onEnd();
  };
  const release = () => {
    if (drag.current) dropNextClick();
    stop();
  };

  return (
    <div
      className="flatten-table__resizer"
      data-resizes={columnKey}
      aria-hidden
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      // Pressing would focus the header, which sorts on Enter, and select its text.
      onMouseDown={(event: MouseEvent) => event.preventDefault()}
      onClick={(event: MouseEvent) => event.stopPropagation()}
    />
  );
}
