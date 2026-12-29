import { useState, type CSSProperties } from 'react';
import { DatePicker, InputNumber, Slider } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { GRID_NO_DRAG_CLASS } from '../../grid/DashboardGridView';
import { FilterTitle } from './FilterTitle';
import { groupThousands, ungroupThousands } from './numberInput.utils';
import { dayAt, dayIndexOf, type SlicerKind, type SlicerRange } from './slicerFilter.utils';

/** An input's text as a number; `null` when empty or not a number. */
function parseInput(text: string): number | null {
  const number = Number(ungroupThousands(text));
  return text.trim() === '' || Number.isNaN(number) ? null : number;
}

interface SlicerFilterViewProps {
  title?: string;
  titleStyle?: CSSProperties;
  kind: SlicerKind;
  bounds: SlicerRange;
  range: SlicerRange;
  step?: number;
  onChange: (range: SlicerRange) => void;
}

/**
 * v1 `NumberSlicer`: a range slider between the column's min and max, with two inputs (two date pickers for dates).
 * The slider reports when the drag ends; inputs when they lose focus.
 */
export function SlicerFilterView({ title, titleStyle, kind, bounds, range, step, onChange }: SlicerFilterViewProps) {
  // The drag in progress; the picked range otherwise.
  const [dragging, setDragging] = useState<SlicerRange | null>(null);
  const [from, to] = dragging ?? range;
  const isDate = kind === 'date';
  // v1 `useFormat`: plain numbers are grouped by thousands; a date part (a year) is not.
  const grouping = kind === 'number' ? { formatter: (value: number | string | undefined) => groupThousands(String(value ?? '')), parser: ungroupThousands } : undefined;

  const commit = (next: SlicerRange) => {
    setDragging(null);
    const ordered: SlicerRange = next[0] <= next[1] ? next : [next[1], next[0]];
    if (ordered[0] !== range[0] || ordered[1] !== range[1]) onChange(ordered);
  };
  const toNumber = (value: number | null, fallback: number) => (value === null ? fallback : Math.min(Math.max(value, bounds[0]), bounds[1]));
  const toDate = (value: Dayjs | null, fallback: number) => (value ? toNumber(value.valueOf(), fallback) : fallback);

  // Dates slide by day, counted from the first one; a handle that stays keeps its exact time.
  const handles = isDate ? [dayIndexOf(from, bounds[0]), dayIndexOf(to, bounds[0])] : [from, to];
  const slid = ([start = handles[0]!, end = handles[1]!]: number[]): SlicerRange =>
    isDate ? [start === handles[0] ? from : dayAt(start, bounds[0]), end === handles[1] ? to : dayAt(end, bounds[0])] : [start, end];

  const dayText = (day = 0) => dayjs(dayAt(day, bounds[0])).format('DD/MM/YYYY');

  return (
    <div className={`filter-widget filter-widget--padded ${GRID_NO_DRAG_CLASS}`}>
      <FilterTitle text={title} style={titleStyle} className="mb-2" />
      <div className="mb-4 flex shrink-0 gap-2">
        {isDate ? (
          <>
            <DatePicker aria-label="From" className="filter-input w-1/2" allowClear={false} value={dayjs(from)} onChange={value => commit([toDate(value, from), to])} format="DD/MM/YYYY" />
            <DatePicker aria-label="To" className="filter-input w-1/2" allowClear={false} value={dayjs(to)} onChange={value => commit([from, toDate(value, to)])} format="DD/MM/YYYY" />
          </>
        ) : (
          <>
            <InputNumber
              aria-label="From"
              className="filter-input filter-input--slicer w-1/2!"
              controls={false}
              min={bounds[0]}
              max={bounds[1]}
              {...grouping}
              key={`from-${from}`}
              defaultValue={from}
              onBlur={event => commit([toNumber(parseInput(event.target.value), from), to])}
              // antd listens on the box around the input, so `currentTarget` is not the input.
              onPressEnter={event => (event.target as HTMLInputElement).blur()}
            />
            <InputNumber
              aria-label="To"
              className="filter-input filter-input--slicer w-1/2!"
              controls={false}
              min={bounds[0]}
              max={bounds[1]}
              {...grouping}
              key={`to-${to}`}
              defaultValue={to}
              onBlur={event => commit([from, toNumber(parseInput(event.target.value), to)])}
              // antd listens on the box around the input, so `currentTarget` is not the input.
              onPressEnter={event => (event.target as HTMLInputElement).blur()}
            />
          </>
        )}
      </div>
      <Slider
        className="filter-slider"
        range
        min={isDate ? 0 : bounds[0]}
        max={isDate ? dayIndexOf(bounds[1], bounds[0]) : bounds[1]}
        step={isDate ? 1 : (step ?? 1)}
        value={handles}
        tooltip={isDate ? { formatter: dayText } : undefined}
        ariaLabelForHandle={['From handle', 'To handle']}
        ariaValueTextFormatterForHandle={isDate ? dayText : undefined}
        onChange={next => setDragging(slid(next))}
        onChangeComplete={next => commit(slid(next))}
      />
    </div>
  );
}
