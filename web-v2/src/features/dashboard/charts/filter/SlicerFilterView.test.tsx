import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ControlValues } from '@/core/query/controlValues';
import { slicerRangeOf, slicerToControl, type SlicerKind, type SlicerRange } from './slicerFilter.utils';
import { SlicerFilterView } from './SlicerFilterView';

interface SlicerProps {
  kind: SlicerKind;
  bounds: SlicerRange;
  picked?: ControlValues;
}

/** The slicer as on a dashboard: what it reports becomes its control's values, which it then shows. */
function Slicer({ kind, bounds, picked }: SlicerProps) {
  const [values, setValues] = useState(picked);
  return (
    <>
      <SlicerFilterView kind={kind} bounds={bounds} range={slicerRangeOf(values, bounds, kind)} step={1} onChange={range => setValues(slicerToControl(range, bounds, kind))} />
      <output>{JSON.stringify(values ?? null)}</output>
    </>
  );
}

const values = () => JSON.parse(screen.getByRole('status').textContent ?? '') as ControlValues;

const KEY_CODES = { left: 37, right: 39, end: 35 } as const;

/** Moves a handle with the keyboard; rc-slider reads the key code. */
function move(handle: 'from' | 'to', key: keyof typeof KEY_CODES) {
  const slider = screen.getAllByRole('slider')[handle === 'from' ? 0 : 1]!;
  fireEvent.keyDown(slider, { which: KEY_CODES[key], keyCode: KEY_CODES[key] });
  fireEvent.keyUp(slider, { which: KEY_CODES[key], keyCode: KEY_CODES[key] });
}

const picked = { min_value: ['2026-01-05 00:00:00'], max_value: ['2026-04-01 23:59:59'] };

describe('SlicerFilterView', () => {
  describe.each([
    ['whole days, a slicer without column', new Date(2026, 0, 1), new Date(2026, 4, 10, 23, 59, 59, 999)],
    ["a column's first and last time, in the afternoon", new Date(2026, 0, 1, 13, 20), new Date(2026, 4, 10, 16, 45)],
    ["a column's first and last time, in the morning", new Date(2026, 0, 1, 9, 5), new Date(2026, 4, 10, 8)]
  ])('dates between %s', (_, first, last) => {
    const bounds = [first.getTime(), last.getTime()] as const;

    it('keeps the end while From moves', () => {
      render(<Slicer kind="date" bounds={bounds} picked={picked} />);
      for (const day of ['06', '07', '08']) {
        move('from', 'right');
        expect(values()).toEqual({ min_value: [`2026-01-${day} 00:00:00`], max_value: ['2026-04-01 23:59:59'] });
      }
    });

    it('keeps the start while To moves', () => {
      render(<Slicer kind="date" bounds={bounds} picked={picked} />);
      for (const day of ['2026-03-31', '2026-03-30', '2026-03-29']) {
        move('to', 'left');
        expect(values()).toEqual({ min_value: ['2026-01-05 00:00:00'], max_value: [`${day} 23:59:59`] });
      }
    });

    it('clears the value once From is back on the first day', () => {
      render(<Slicer kind="date" bounds={bounds} />);
      move('from', 'right');
      expect(values()).toEqual({ min_value: ['2026-01-02 00:00:00'], max_value: ['2026-05-10 23:59:59'] });
      move('from', 'left');
      expect(values()).toEqual({});
    });

    it('clears the value once To is back on the last day', () => {
      render(<Slicer kind="date" bounds={bounds} />);
      move('to', 'left');
      expect(values()).toEqual({ min_value: ['2026-01-01 00:00:00'], max_value: ['2026-05-09 23:59:59'] });
      move('to', 'right');
      expect(values()).toEqual({});
    });

    it('leaves To at the end while only From moves', () => {
      render(<Slicer kind="date" bounds={bounds} />);
      move('from', 'right');
      const to = screen.getAllByRole('slider')[1];
      expect(to).toHaveAttribute('aria-valuenow', to?.getAttribute('aria-valuemax'));
    });

    it('clears the value once it covers everything', () => {
      render(<Slicer kind="date" bounds={bounds} picked={{ ...picked, min_value: ['2026-01-01 00:00:00'] }} />);
      move('to', 'end');
      expect(values()).toEqual({});
    });
  });

  it('clears a number slicer moved back to its ends', () => {
    render(<Slicer kind="number" bounds={[0, 100]} />);
    move('from', 'right');
    expect(values()).toEqual({ min_value: ['1'], max_value: ['100'] });
    move('from', 'left');
    expect(values()).toEqual({});
  });

  it('moves the ends of a number slicer by its step', () => {
    render(<Slicer kind="number" bounds={[0, 100]} picked={{ min_value: ['10'], max_value: ['20'] }} />);
    move('from', 'right');
    expect(values()).toEqual({ min_value: ['11'], max_value: ['20'] });
    move('to', 'left');
    expect(values()).toEqual({ min_value: ['11'], max_value: ['19'] });
  });

  it('applies a number typed in its boxes on Enter', async () => {
    render(<Slicer kind="number" bounds={[0, 100]} picked={{ min_value: ['10'], max_value: ['20'] }} />);
    await userEvent.clear(screen.getByRole('spinbutton', { name: 'From' }));
    await userEvent.type(screen.getByRole('spinbutton', { name: 'From' }), '15{Enter}');
    expect(values()).toEqual({ min_value: ['15'], max_value: ['20'] });
    await userEvent.clear(screen.getByRole('spinbutton', { name: 'To' }));
    await userEvent.type(screen.getByRole('spinbutton', { name: 'To' }), '30{Enter}');
    expect(values()).toEqual({ min_value: ['15'], max_value: ['30'] });
  });

  it('shows the end in place of a number past it, and reports nothing when that is where it was', async () => {
    render(<Slicer kind="number" bounds={[0, 1000]} />);
    const to = screen.getByRole('spinbutton', { name: 'To' });
    await userEvent.clear(to);
    await userEvent.type(to, '5000{Enter}');
    expect(to).toHaveValue('1,000');
    const from = screen.getByRole('spinbutton', { name: 'From' });
    await userEvent.clear(from);
    await userEvent.type(from, '-5{Enter}');
    expect(from).toHaveValue('0');
    expect(values()).toBeNull();
  });

  it('goes from one box to the other with Tab', async () => {
    render(<Slicer kind="number" bounds={[0, 100]} />);
    await userEvent.clear(screen.getByRole('spinbutton', { name: 'From' }));
    await userEvent.type(screen.getByRole('spinbutton', { name: 'From' }), '15');
    await userEvent.tab();
    expect(values()).toEqual({ min_value: ['15'], max_value: ['100'] });
    expect(screen.getByRole('spinbutton', { name: 'To' })).toHaveFocus();
  });

  it('names its handles, and reads a date as its day', () => {
    const { unmount } = render(<Slicer kind="date" bounds={[new Date(2026, 0, 1).getTime(), new Date(2026, 4, 10).getTime()]} />);
    move('from', 'right');
    expect(screen.getByRole('slider', { name: 'From handle' })).toHaveAttribute('aria-valuetext', '02/01/2026');
    expect(screen.getByRole('slider', { name: 'To handle' })).toHaveAttribute('aria-valuetext', '10/05/2026');
    unmount();
    render(<Slicer kind="number" bounds={[0, 100]} />);
    expect(screen.getByRole('slider', { name: 'To handle' })).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('slider', { name: 'To handle' })).not.toHaveAttribute('aria-valuetext');
  });
});
