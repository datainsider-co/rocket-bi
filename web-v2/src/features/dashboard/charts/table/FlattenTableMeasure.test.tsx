import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Paging } from '@/core/query/QueryRequest';
import type { TableSort } from '@/core/query/tableSort';
import type { TableHeader } from '@/core/query/VisualizationResponse';
import { FlattenTableView } from './FlattenTableView';
import { tableLookOf } from './tableStyle.utils';

/**
 * antd watches the columns' widths through a hidden row and renders every cell again when one changes. jsdom has no
 * layout, so the observer and the cells' width are stand-ins here; the table's own CSS is the real one.
 */
const observed = new Set<Element>();
let notify: ResizeObserverCallback = () => {};
let laidOutWidth = 150;

class FakeResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    notify = callback;
  }
  observe = (target: Element) => void observed.add(target);
  unobserve = (target: Element) => void observed.delete(target);
  disconnect = () => observed.clear();
}

const isDrawn = (element: Element) => !element.closest('tr') || getComputedStyle(element.closest('tr') as Element).display !== 'none';

/** The browser lays the columns out at a new width and tells antd. */
async function layOut(width: number) {
  laidOutWidth = width;
  await act(async () => notify([...observed].map(target => ({ target }) as unknown as ResizeObserverEntry), {} as ResizeObserver));
}

const style = document.createElement('style');

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  style.textContent = readFileSync(`${import.meta.dirname}/FlattenTable.css`, 'utf8');
  document.head.append(style);
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
    return isDrawn(this) ? document.body : null;
  });
  vi.spyOn(HTMLTableCellElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return isDrawn(this) ? laidOutWidth : 0;
  });
  vi.spyOn(HTMLTableCellElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 0, isDrawn(this) ? laidOutWidth : 0, 48);
  });
});

afterAll(() => {
  style.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("does not let antd's measuring draw the cells again during a drag, and has it measure after the drag", async () => {
  const header: TableHeader = { key: '0', label: 'revenue', isGroupBy: false, isTextLeft: false, formatterKey: '', children: [] };
  const numberFormat = vi.fn<(value: number) => string>(String);
  render(
    <FlattenTableView
      response={{ kind: 'json_table', headers: [header], records: [{ '0': 1 }], total: 1 }}
      paging={{ from: 0, size: 20 }}
      onPageChange={vi.fn<(paging: Paging) => void>()}
      onSortChange={vi.fn<(sort: TableSort | undefined) => void>()}
      numberFormat={numberFormat}
      look={tableLookOf({})}
    />
  );
  await layOut(150);
  const handle = screen.getByRole('columnheader', { name: 'revenue' }).querySelector('.flatten-table__resizer') as Element;
  fireEvent.pointerDown(handle, { isPrimary: true, pointerId: 1, button: 0, clientX: 300 });
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 310 });
  await layOut(160);
  numberFormat.mockClear();

  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 340 });
  await layOut(190);
  expect(numberFormat).not.toHaveBeenCalled();

  fireEvent.pointerUp(handle, { pointerId: 1 });
  await layOut(190);
  expect(numberFormat).toHaveBeenCalled();
});
