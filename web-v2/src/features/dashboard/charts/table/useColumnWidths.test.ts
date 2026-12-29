import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { TableHeader } from '@/core/query/VisualizationResponse';
import { useColumnWidths } from './useColumnWidths';

const leaf = (key: string, label = key): TableHeader => ({ key, label, isGroupBy: false, isTextLeft: false, formatterKey: '', children: [] });
const group = (label: string, children: TableHeader[]): TableHeader => ({ ...leaf(''), label, children });

const render = (headers: TableHeader[]) => renderHook((shown: TableHeader[]) => useColumnWidths(shown), { initialProps: headers });

describe('useColumnWidths', () => {
  it('has no widths until a column is resized', () => {
    expect(render([leaf('a')]).result.current.widths.size).toBe(0);
  });

  it('keeps the width through another page or sort, whose headers are new objects with the same keys', () => {
    const { result, rerender } = render([leaf('a'), group('Online', [leaf('b')])]);
    act(() => result.current.onResize('b', 190));
    rerender([leaf('a', 'renamed'), group('Online', [leaf('b')])]);
    expect([...result.current.widths]).toEqual([['b', 190]]);
  });

  it('keeps the width when the same columns come in another order', () => {
    const { result, rerender } = render([leaf('a'), leaf('b')]);
    act(() => result.current.onResize('b', 190));
    rerender([leaf('b'), leaf('a')]);
    expect(result.current.widths.get('b')).toBe(190);
  });

  it('drops the widths for good once the columns change', () => {
    const { result, rerender } = render([leaf('a'), leaf('b')]);
    act(() => result.current.onResize('a', 190));
    rerender([leaf('a'), leaf('c')]);
    expect(result.current.widths.size).toBe(0);
    rerender([leaf('a'), leaf('b')]);
    expect(result.current.widths.size).toBe(0);
  });

  it.each([
    [49.9, 50],
    [-30, 50],
    [50, 50],
    [50.5, 50.5]
  ])('resizes to %d as %d: no column gets narrower than 50', (width, kept) => {
    const { result } = render([leaf('a')]);
    act(() => result.current.onResize('a', width));
    expect(result.current.widths.get('a')).toBe(kept);
  });

  it('starts a drag from the measured widths as they are, and only while it has none', () => {
    const { result } = render([leaf('a'), leaf('b')]);
    act(() => result.current.onStart(new Map([['a', 150], ['b', 35.5]])));
    act(() => result.current.onResize('a', 200));
    act(() => result.current.onEnd());
    act(() => result.current.onStart(new Map([['a', 1], ['b', 1]])));
    expect([...result.current.widths]).toEqual([['a', 200], ['b', 35.5]]);
  });

  it('is resizing between the start and the end of a drag, or until the columns change', () => {
    const { result, rerender } = render([leaf('a')]);
    expect(result.current.resizing).toBe(false);
    act(() => result.current.onStart(new Map([['a', 150]])));
    expect(result.current.resizing).toBe(true);
    act(() => result.current.onEnd());
    expect(result.current.resizing).toBe(false);
    act(() => result.current.onStart(new Map([['a', 150]])));
    rerender([leaf('b')]);
    expect(result.current.resizing).toBe(false);
  });
});
