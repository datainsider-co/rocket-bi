import { useCallback, useState } from 'react';
import type { TableHeader } from '@/core/query/VisualizationResponse';
import { leafHeaders } from './pivotTable.utils';

/** The width of each leaf column, by its header's key. */
export type ColumnWidths = ReadonlyMap<string, number>;

export const MIN_RESIZED_WIDTH = 50;

const NONE: ColumnWidths = new Map();

interface Sizing {
  /** The keys of the columns the widths are for, in any order. */
  readonly columns: string;
  readonly widths: ColumnWidths;
}

const columnsOf = (headers: readonly TableHeader[]) => JSON.stringify(leafHeaders(headers).map(header => header.key).sort());

/**
 * The widths the viewer dragged a table's columns to, in this view only. They stay on another page or sort, whose
 * headers have the same keys (v1 lost them on every redraw), and go once the table has other columns.
 */
export function useColumnWidths(headers: readonly TableHeader[]) {
  const columns = columnsOf(headers);
  const [sizing, setSizing] = useState<Sizing>({ columns, widths: NONE });
  if (sizing.columns !== columns) setSizing({ columns, widths: NONE });

  const onResize = useCallback((key: string, width: number) => {
    const kept = Math.max(MIN_RESIZED_WIDTH, width);
    setSizing(current => (current.widths.get(key) === kept ? current : { ...current, widths: new Map(current.widths).set(key, kept) }));
  }, []);
  /** The widths the columns have on their own, kept before the first one changes so that the others stay as they are. */
  const onMeasure = useCallback((measured: ColumnWidths) => {
    setSizing(current => (current.widths.size > 0 ? current : { ...current, widths: measured }));
  }, []);

  return { widths: sizing.widths, onResize, onMeasure };
}
