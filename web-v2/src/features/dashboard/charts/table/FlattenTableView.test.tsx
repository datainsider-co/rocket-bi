import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Paging } from '@/core/query/QueryRequest';
import type { TableSort } from '@/core/query/tableSort';
import type { JsonTableResponse, TableHeader } from '@/core/query/VisualizationResponse';
import { GRID_NO_DRAG_CLASS } from '../../grid/DashboardGridView';
import { FlattenTableView, type FlattenTableViewProps } from './FlattenTableView';
import { tableNumberFormat, type OnCellMenu } from './table.utils';
import { tableLookOf } from './tableStyle.utils';

const leaf = (key: string, label: string): TableHeader => ({ key, label, isGroupBy: false, isTextLeft: true, formatterKey: '', children: [] });
const group = (label: string, children: TableHeader[]): TableHeader => ({ ...leaf('', label), children });

const responseOf = (headers: TableHeader[]): JsonTableResponse => ({ kind: 'json_table', headers, records: [{ a: 'Asia', b: 'Japan', c: 'Tea' }], total: 1, minMaxValues: [] });
const flat = () => responseOf([leaf('a', 'region'), leaf('b', 'country'), leaf('c', 'item')]);
const pivot = () => responseOf([leaf('a', 'region'), group('Online', [leaf('b', 'revenue'), leaf('c', 'units')])]);

/** What the browser would have laid out: jsdom has no layout. */
const LAID_OUT: Record<string, number> = { region: 150, country: 220.5, item: 35, revenue: 220.5, units: 35, Online: 255.5 };

function renderTable(props: Partial<FlattenTableViewProps> = {}) {
  const onSortChange = vi.fn<(sort: TableSort | undefined) => void>();
  /** What the table is in: a widget on a grid, the chart builder. */
  const onOuterPointerDown = vi.fn<() => void>();
  const tableOf = (changed: Partial<FlattenTableViewProps>) => (
    <div role="presentation" onPointerDown={onOuterPointerDown}>
      <FlattenTableView
        response={flat()}
        paging={{ from: 0, size: 20 }}
        onPageChange={vi.fn<(paging: Paging) => void>()}
        onSortChange={onSortChange}
        numberFormat={tableNumberFormat({})}
        look={tableLookOf({})}
        {...props}
        {...changed}
      />
    </div>
  );
  const { rerender } = render(tableOf({}));
  return { onSortChange, onOuterPointerDown, update: (changed: Partial<FlattenTableViewProps>) => rerender(tableOf(changed)) };
}

const headerOf = (name: string) => screen.getByRole('columnheader', { name });

function handleOf(name: string): HTMLElement {
  const handle = headerOf(name).querySelector<HTMLElement>('.flatten-table__resizer');
  if (!handle) throw new Error(`no handle on ${name}`);
  return handle;
}

const press = (name: string, x: number, init: PointerEventInit = {}) => fireEvent.pointerDown(handleOf(name), { isPrimary: true, pointerId: 1, button: 0, clientX: x, ...init });
const move = (name: string, x: number, pointerId = 1) => fireEvent.pointerMove(handleOf(name), { pointerId, clientX: x });
const release = (name: string) => fireEvent.pointerUp(handleOf(name), { pointerId: 1 });

function drag(name: string, from: number, to: number) {
  press(name, from);
  move(name, to);
  release(name);
}

/** A width as the browser reads it, through the variable it names. */
function resolved(element: HTMLElement): string {
  const variable = /^var\((.+)\)$/.exec(element.style.width)?.[1];
  return variable ? (element.closest<HTMLElement>('.flatten-table')?.style.getPropertyValue(variable) ?? '') : element.style.width;
}
const columnWidths = () => [...document.querySelectorAll<HTMLElement>('colgroup > col')].map(resolved);
const tableWidth = () => resolved(screen.getByRole('table'));

beforeEach(() => {
  vi.spyOn(HTMLTableCellElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 0, LAID_OUT[this.textContent], 48);
  });
});
afterEach(() => vi.restoreAllMocks());

describe('FlattenTableView pinned column', () => {
  const groupFirst = responseOf([{ ...leaf('a', 'region'), isGroupBy: true }, group('Online', [leaf('b', 'revenue'), leaf('c', 'units')])]);
  const pinned = () => [...document.querySelectorAll('.ant-table-cell-fix-start')].map(cell => cell.textContent);

  it('pins only when asked to, and only a first column that groups the rows', () => {
    const { update } = renderTable({ response: groupFirst });
    expect(pinned()).toEqual([]);
    update({ pinFirst: true });
    expect(pinned()).toEqual(['region', 'Asia']);
    update({ pinFirst: true, response: pivot() });
    expect(pinned()).toEqual([]);
  });

  it('stays pinned, with its handle, once a column is resized', () => {
    renderTable({ response: groupFirst, pinFirst: true, wide: true });
    drag('region', 300, 340);
    expect(columnWidths()).toEqual(['190px', '220.5px', '35px']);
    expect(pinned()).toEqual(['region', 'Asia']);
  });
});

describe('FlattenTableView column widths', () => {
  it('shares the card between the columns until one is resized', () => {
    renderTable();
    expect(columnWidths()).toEqual([]);
    expect(tableWidth()).toBe('450px');
  });

  it("drags a column's edge, keeps the others as wide as they were and does not sort", () => {
    const { onSortChange } = renderTable();
    drag('region', 300, 340);
    fireEvent.click(handleOf('region'));
    expect(columnWidths()).toEqual(['190px', '220.5px', '35px']);
    expect(tableWidth()).toBe('445.5px');
    expect(onSortChange).not.toHaveBeenCalled();
  });

  it('follows the pointer from where it was pressed, back again too, down to 50', () => {
    renderTable();
    press('region', 300);
    move('region', 340);
    move('region', 300);
    expect(columnWidths()[0]).toBe('150px');
    move('region', 100);
    expect(columnWidths()[0]).toBe('50px');
  });

  it('measures in the page as drawn, when it is scaled down to fit', () => {
    vi.spyOn(HTMLTableElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 500, 100));
    vi.spyOn(HTMLTableElement.prototype, 'offsetWidth', 'get').mockReturnValue(1000);
    renderTable();
    drag('region', 300, 340);
    expect(columnWidths()).toEqual(['380px', '441px', '70px']);
  });

  it.each([300, 302, 298])('takes a press that moves from 300 to %d for a jitter, not a drag', to => {
    const { onSortChange } = renderTable();
    drag('item', 300, to);
    fireEvent.click(headerOf('item'));
    expect(columnWidths()).toEqual([]);
    expect(onSortChange).not.toHaveBeenCalled();
  });

  it('follows every move once the drag has started, however small', () => {
    renderTable();
    press('region', 300);
    move('region', 303);
    move('region', 301);
    expect(columnWidths()[0]).toBe('151px');
  });

  it('draws no cell again while the pointer moves, nor when it is released', () => {
    const numberFormat = vi.fn<(value: number) => string>(String);
    const numbers = { ...responseOf([leaf('a', 'region'), { ...leaf('b', 'country'), isTextLeft: false }]), records: [{ a: 'Asia', b: 1 }] };
    renderTable({ response: numbers, numberFormat });
    press('region', 300);
    move('region', 310);
    numberFormat.mockClear();
    move('region', 320);
    move('region', 340);
    expect(columnWidths()[0]).toBe('190px');
    release('region');
    expect(columnWidths()[0]).toBe('190px');
    expect(numberFormat).not.toHaveBeenCalled();
  });

  it.each([
    ['released', fireEvent.pointerUp],
    ['cancelled', fireEvent.pointerCancel],
    ['taken away', fireEvent.lostPointerCapture]
  ])('keeps the last width when the pointer is %s, and stops there', (_how, end) => {
    renderTable();
    press('region', 300);
    move('region', 340);
    end(handleOf('region'), { pointerId: 1 });
    move('region', 400);
    expect(columnWidths()).toEqual(['190px', '220.5px', '35px']);
    expect(tableWidth()).toBe('445.5px');
  });

  it('does not follow the pointer after the drag, a cancelled drag, another pointer or a right press', () => {
    renderTable();
    move('region', 340);
    press('region', 300, { button: 2 });
    move('region', 340);
    press('region', 300);
    move('region', 340, 2);
    fireEvent.pointerCancel(handleOf('region'), { pointerId: 1 });
    move('region', 340);
    drag('region', 300, 300);
    move('region', 340);
    expect(columnWidths()).toEqual([]);
  });

  it('keeps the widths on another page and sort, and drops them with the columns', () => {
    const { update } = renderTable();
    drag('region', 300, 340);
    update({ response: flat(), paging: { from: 20, size: 20 }, sort: { column: 'country', direction: 'ASC' } });
    expect(columnWidths()).toEqual(['190px', '220.5px', '35px']);
    update({ response: responseOf([leaf('a', 'region'), leaf('b', 'country')]) });
    expect(columnWidths()).toEqual([]);
    expect(tableWidth()).toBe('300px');
  });

  it("resizes a pivot table's leaf columns only", () => {
    renderTable({ response: pivot(), wide: true });
    expect(tableWidth()).toBe('max-content');
    expect(headerOf('Online').querySelector('.flatten-table__resizer')).toBeNull();
    drag('revenue', 300, 340);
    expect(columnWidths()).toEqual(['150px', '260.5px', '35px']);
    expect(tableWidth()).toBe('445.5px');
  });
});

describe('FlattenTableView resizing and sorting', () => {
  it('does not sort by the click the browser sends to the header after a drag, and sorts by the next one', async () => {
    const { onSortChange } = renderTable();
    drag('region', 300, 340);
    fireEvent.click(headerOf('region'));
    expect(onSortChange).not.toHaveBeenCalled();
    await new Promise(resolve => setTimeout(resolve));
    await userEvent.click(headerOf('region'));
    expect(onSortChange).toHaveBeenCalledExactlyOnceWith({ column: 'region', direction: 'ASC' });
  });

  it('does not leave the header focused, where Enter would sort', async () => {
    const { onSortChange } = renderTable();
    await userEvent.click(handleOf('region'));
    expect(headerOf('region')).not.toHaveFocus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter', keyCode: 13 });
    expect(onSortChange).not.toHaveBeenCalled();
    fireEvent.keyDown(headerOf('region'), { key: 'Enter', keyCode: 13 });
    expect(onSortChange).toHaveBeenCalledOnce();
  });

  describe('the header tooltip', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    const hoverFor = (ms: number) => act(() => vi.advanceTimersByTime(ms));

    it('opens on a header the pointer rests on', () => {
      renderTable();
      fireEvent.mouseEnter(headerOf('region'));
      hoverFor(1500);
      expect(screen.getByRole('tooltip')).toHaveTextContent('region');
    });

    it('stays closed through a drag, and after it until the pointer comes back', () => {
      renderTable();
      fireEvent.mouseEnter(headerOf('region'));
      press('region', 300);
      move('region', 340);
      hoverFor(1500);
      expect(screen.queryByRole('tooltip')).toBeNull();
      release('region');
      hoverFor(1500);
      expect(screen.queryByRole('tooltip')).toBeNull();
    });
  });

  it('starts no drag of what the table is in', () => {
    const { onOuterPointerDown } = renderTable();
    press('region', 300);
    expect(onOuterPointerDown).not.toHaveBeenCalled();
    // react-grid-layout drags by mouse and touch events, unless they come from inside this class.
    expect(handleOf('region').closest(`.${GRID_NO_DRAG_CLASS}`)).not.toBeNull();
  });

  it('leaves a right click on the handle to the card, like the rest of the header', () => {
    const onCellMenu = vi.fn<OnCellMenu>();
    renderTable({ onCellMenu });
    expect(fireEvent.contextMenu(handleOf('region'))).toBe(true);
    expect(onCellMenu).not.toHaveBeenCalled();
  });
});
