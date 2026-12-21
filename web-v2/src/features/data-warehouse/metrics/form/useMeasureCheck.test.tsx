import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DiProvider } from '@/app/di/DiContext';
import { createContainer } from '@/core/di/Container';
import type { MeasureExpr } from '@/core/semantic/MetricDefinition';
import { SemanticService } from '@/core/semantic/SemanticService';
import { ApiError } from '@/shared/http/ApiError';
import { fakeSemanticService } from '../testing';
import { useMeasureCheck } from './useMeasureCheck';

interface Request {
  readonly dbName: string;
  readonly tblName: string;
  readonly formula: string;
  readonly signal: AbortSignal;
  readonly resolve: (measure: MeasureExpr) => void;
  readonly reject: (error: Error) => void;
}

const column = (name: string): MeasureExpr => ({ kind: 'column', column: name });

/** The hook with a server whose answers the test gives, in any order. */
function setup(formula: string) {
  const requests: Request[] = [];
  const parseMeasure = vi.fn<SemanticService['parseMeasure']>(
    (dbName, tblName, expression, signal) =>
      new Promise((resolve, reject) => requests.push({ dbName, tblName, formula: expression, signal: signal!, resolve, reject }))
  );
  const container = createContainer([di => di.bindValue(SemanticService, fakeSemanticService({ parseMeasure }))]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DiProvider container={container}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </DiProvider>
  );
  const hook = renderHook(source => useMeasureCheck(source), { wrapper, initialProps: { dbName: 'sales', tblName: 'orders', formula } });
  return { requests, ...hook };
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('useMeasureCheck', () => {
  it('checks the formula it opens with right away', async () => {
    const { requests, result } = setup('amount');
    expect(result.current).toMatchObject({ checking: true });
    await advance(0);
    expect(requests).toHaveLength(1);

    await act(async () => requests[0]!.resolve(column('amount')));
    await advance(0);

    expect(result.current).toEqual({ checking: false, measure: column('amount') });
  });

  it('has nothing to check without a formula or a table', async () => {
    const { requests, result, rerender } = setup('  ');
    rerender({ dbName: 'sales', tblName: '', formula: 'amount' });
    await advance(1000);

    expect(requests).toHaveLength(0);
    expect(result.current).toEqual({ checking: false });
  });

  it('asks once, 300 ms after the last change', async () => {
    const { requests, rerender } = setup('');
    for (const formula of ['a', 'am', 'amount']) {
      rerender({ dbName: 'sales', tblName: 'orders', formula });
      await advance(200);
    }
    expect(requests).toHaveLength(0);
    await advance(100);

    expect(requests.map(request => request.formula)).toEqual(['amount']);
  });

  it('cancels the earlier request and never uses its answer for another formula', async () => {
    const { requests, result, rerender } = setup('amount');
    await advance(0);
    rerender({ dbName: 'sales', tblName: 'orders', formula: 'amount - cost' });

    expect(requests[0]!.signal.aborted).toBe(true);
    await act(async () => requests[0]!.resolve(column('amount')));
    await advance(0);
    expect(result.current).toEqual({ checking: true });

    await advance(300);
    await act(async () => requests[1]!.reject(new ApiError("column 'cost' not found in sales.orders at position 9", 400, 'bad_request')));
    await advance(0);
    expect(result.current).toEqual({ checking: false, error: "column 'cost' not found in sales.orders at position 9" });
  });

  it('does not use the answer about one table for another', async () => {
    const { requests, result, rerender } = setup('amount');
    await advance(0);
    await act(async () => requests[0]!.resolve(column('amount')));
    await advance(0);

    rerender({ dbName: 'sales', tblName: 'returns', formula: 'amount' });

    expect(result.current).toEqual({ checking: true });
    await advance(300);
    expect(requests[1]).toMatchObject({ tblName: 'returns', formula: 'amount' });
  });

  it('can ask again when the server could not answer, not when it refused the formula', async () => {
    const { requests, result } = setup('amount');
    await advance(0);
    await act(async () => requests[0]!.reject(new Error('Network error')));
    await advance(0);
    expect(result.current).toMatchObject({ checking: false, error: 'Network error' });

    act(() => result.current.retry?.());
    await advance(0);
    await act(async () => requests[1]!.resolve(column('amount')));
    await advance(0);

    expect(result.current.measure).toEqual(column('amount'));
  });
});
