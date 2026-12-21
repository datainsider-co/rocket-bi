import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { DiProvider } from '@/app/di/DiContext';
import { createContainer } from '@/core/di/Container';
import type { JsonObject } from '@/core/json/json';
import { definitionOf, type MetricDefinition } from '@/core/semantic/MetricDefinition';
import { SemanticService } from '@/core/semantic/SemanticService';
import { aMetric, definitionJson, fakeSemanticService } from '../testing';
import type { MetricPreviewState } from './metricPreview.utils';
import { useMetricPreview } from './useMetricPreview';

const NOW = new Date(2026, 0, 15);
const LAST_MONTH = { from: '2025-12-01', to: '2026-01-01' };
const RATIO: MetricDefinition = { kind: 'ratio', numeratorId: 1, denominatorId: 2 };

/** A new object each time, as the form gives. */
const sumOf = (column: string, overrides: JsonObject = {}) =>
  definitionOf(definitionJson({ measure: { class_name: 'column', column }, ...overrides })) as MetricDefinition;
const result = (value: unknown) => ({ headers: ['preview'], records: [[value]] });
const monthsOf = (state: MetricPreviewState) => (state.kind === 'values' ? state.months : undefined);

interface Props {
  definition?: MetricDefinition;
  runningMetricId?: number;
  isChecking?: boolean;
  now?: () => Date;
}

function setup(initialProps: Props, overrides: Partial<SemanticService> = {}) {
  const service = fakeSemanticService({ preview: vi.fn<SemanticService['preview']>(async () => result(110)), ...overrides });
  const container = createContainer([di => di.bindValue(SemanticService, service)]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DiProvider container={container}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </DiProvider>
  );
  const hook = renderHook(({ definition, now = () => NOW, ...options }: Props) => useMetricPreview(definition, { ...options, now }), {
    wrapper,
    initialProps
  });
  return { service, hook, preview: vi.mocked(service.preview), query: vi.mocked(service.query), state: () => hook.result.current };
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The pause after a change, then time for the answers: React renders between two passes, not within one. */
async function settle() {
  await pass(500);
  for (let round = 0; round < 3; round++) await pass(10);
}

describe('useMetricPreview', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('asks nothing without a definition', async () => {
    const { service, state } = setup({ runningMetricId: 7 });
    await settle();

    expect(state()).toEqual({ kind: 'incomplete' });
    expect(service.preview).not.toHaveBeenCalled();
    expect(service.query).not.toHaveBeenCalled();
    expect(service.list).not.toHaveBeenCalled();
  });

  it('asks once per month for the last six, and takes the last one as the value', async () => {
    const { preview, state } = setup(
      { definition: sumOf('amount') },
      { preview: vi.fn<SemanticService['preview']>(async ({ timeRange }) => result(timeRange?.from === LAST_MONTH.from ? 42 : null)) }
    );
    await settle();

    expect(preview.mock.calls.map(([request]) => request.timeRange?.from)).toEqual([
      '2025-07-01',
      '2025-08-01',
      '2025-09-01',
      '2025-10-01',
      '2025-11-01',
      '2025-12-01'
    ]);
    expect(preview.mock.calls.every(([request]) => request.dimensions === undefined)).toBe(true);
    expect(state()).toMatchObject({ kind: 'values', headline: { label: 'Dec 2025', value: 42 }, isUpdating: false });
    expect(state()).toMatchObject({ months: [{ value: null }, { value: null }, { value: null }, { value: null }, { value: null }, { value: 42 }] });
  });

  it('asks one round for three quick changes, 500 ms after the last', async () => {
    const { hook, preview } = setup({});
    for (const column of ['a', 'b', 'c']) {
      hook.rerender({ definition: sumOf(column) });
      await pass(100);
    }
    await pass(399);
    expect(preview).not.toHaveBeenCalled();

    await pass(10);
    expect(preview).toHaveBeenCalledTimes(6);
    expect(preview.mock.calls.every(([request]) => JSON.stringify(request.definition).includes('"column":"c"'))).toBe(true);
  });

  it('does not ask again, nor wait longer, for a new object that means the same', async () => {
    const { hook, preview, state } = setup({ definition: sumOf('a') });
    await settle();
    const before = state();
    hook.rerender({ definition: sumOf('a') });
    expect(state()).toEqual(before);
    // The very same array, so the chart is not drawn again for every key typed in the form.
    expect(monthsOf(before)).toHaveLength(6);
    expect(monthsOf(state())).toBe(monthsOf(before));
    await settle();
    expect(preview).toHaveBeenCalledTimes(6);

    hook.rerender({ definition: sumOf('b') });
    await pass(300);
    hook.rerender({ definition: sumOf('b') });
    await pass(250);
    expect(preview).toHaveBeenCalledTimes(12);
  });

  it('keeps the old numbers, marked, until the new definition is answered', async () => {
    let answerNew: () => void = () => {};
    const released = new Promise<void>(resolve => {
      answerNew = resolve;
    });
    const { hook, preview, state } = setup({ definition: sumOf('a') });
    await settle();
    preview.mockImplementation(async () => {
      await released;
      return result(5);
    });

    hook.rerender({ definition: sumOf('b') });
    expect(state()).toMatchObject({ headline: { value: 110 }, isUpdating: true });
    await settle();
    expect(preview).toHaveBeenCalledTimes(12);
    expect(state()).toMatchObject({ headline: { value: 110 }, isUpdating: true });

    answerNew();
    await settle();
    expect(state()).toMatchObject({ headline: { value: 5 }, isUpdating: false });
  });

  it('keeps the old numbers, marked, while the formula is being checked', async () => {
    const { hook, preview, state } = setup({ definition: sumOf('a') });
    await settle();

    hook.rerender({ isChecking: true });
    await settle();
    expect(state()).toMatchObject({ headline: { value: 110 }, isUpdating: true });
    expect(preview).toHaveBeenCalledTimes(6);

    hook.rerender({ isChecking: false });
    expect(state()).toEqual({ kind: 'incomplete' });
  });

  it('is loading while the first formula is being checked', () => {
    expect(setup({ isChecking: true }).state()).toEqual({ kind: 'loading' });
  });

  it('drops what it was asking when the definition changes', async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const { hook } = setup(
      { definition: sumOf('a') },
      {
        preview: (_request, signal) => {
          signals.push(signal);
          return new Promise(() => {});
        }
      }
    );
    await settle();
    hook.rerender({ definition: sumOf('b') });

    expect(signals.map(signal => signal?.aborted)).toEqual([true, true, true, true, true, true]);
  });

  it('forgets an error as soon as the definition changes', async () => {
    const { hook, preview, state } = setup(
      { definition: sumOf('a') },
      { preview: vi.fn<SemanticService['preview']>(() => Promise.reject(new Error('table sales.nope not found'))) }
    );
    await settle();
    expect(state()).toEqual({ kind: 'failed', message: 'table sales.nope not found' });

    preview.mockResolvedValue(result(3));
    hook.rerender({ definition: sumOf('b') });
    expect(state()).toEqual({ kind: 'loading' });
    await settle();
    expect(state()).toMatchObject({ kind: 'values', headline: { value: 3 } });
  });

  it('takes all data of a definition without a time field, the running value too', async () => {
    const { preview, query, state } = setup(
      { definition: sumOf('amount', { time_field: undefined }), runningMetricId: 7 },
      { query: vi.fn<SemanticService['query']>(async () => result(100)) }
    );
    await settle();

    expect(preview).toHaveBeenCalledTimes(1);
    expect(preview.mock.calls[0]?.[0].timeRange).toBeUndefined();
    expect(query.mock.calls.map(([request]) => request)).toEqual([{ metricIds: [7], timeRange: undefined }]);
    expect(state()).toMatchObject({ headline: { label: 'All data', value: 110 }, comparison: { running: { label: 'All data', value: 100 }, change: 0.1 } });
    expect(state()).not.toHaveProperty('months');
  });

  it('compares with the running value of the same month', async () => {
    const { query, state } = setup(
      { definition: sumOf('amount'), runningMetricId: 7 },
      { query: vi.fn<SemanticService['query']>(async () => result(100)) }
    );
    await settle();

    expect(query.mock.calls.map(([request]) => request)).toEqual([{ metricIds: [7], timeRange: LAST_MONTH }]);
    expect(state()).toMatchObject({ headline: { value: 110 }, comparison: { running: { label: 'Dec 2025', value: 100 }, change: 0.1 } });
  });

  it('still previews when the running metric cannot be asked for the month', async () => {
    const reason = "metric 'revenue' has no time field, so it cannot be filtered by a time range";
    const { state } = setup(
      { definition: sumOf('amount'), runningMetricId: 7 },
      { query: vi.fn<SemanticService['query']>(async () => Promise.reject(new Error(reason))) }
    );
    await settle();

    expect(state()).toMatchObject({ kind: 'values', headline: { value: 110 }, comparison: { running: { reason } } });
    expect(state()).not.toHaveProperty('comparison.change');
  });

  describe('of a ratio', () => {
    const components = (denominator: JsonObject) => [aMetric({ id: 1 }), aMetric({ id: 2, definition: definitionJson(denominator) })];

    it('waits for the components, then asks for the last month', async () => {
      let load: () => void = () => {};
      const loaded = new Promise<void>(resolve => {
        load = resolve;
      });
      const { preview, state } = setup(
        { definition: RATIO },
        {
          list: async () => {
            await loaded;
            return { total: 2, data: components({}) };
          }
        }
      );
      await settle();
      expect(preview).not.toHaveBeenCalled();
      expect(state()).toEqual({ kind: 'loading' });

      load();
      await settle();
      expect(preview.mock.calls.map(([request]) => request)).toEqual([{ definition: RATIO, timeRange: LAST_MONTH }]);
      expect(state()).toMatchObject({ headline: { label: 'Dec 2025', value: 110 } });
    });

    it('takes all data when a component has no time field', async () => {
      const { preview, state } = setup({ definition: RATIO }, { list: async () => ({ total: 2, data: components({ time_field: undefined }) }) });
      await settle();

      expect(preview.mock.calls.map(([request]) => request)).toEqual([{ definition: RATIO, timeRange: undefined }]);
      expect(state()).toMatchObject({ headline: { label: 'All data' } });
    });

    it('asks for the last month when the components cannot be read', async () => {
      const { preview } = setup({ definition: RATIO }, { list: () => Promise.reject(new Error('nope')) });
      await settle();

      expect(preview.mock.calls.map(([request]) => request.timeRange)).toEqual([LAST_MONTH]);
    });
  });

  it('keeps the months of the moment it was opened', async () => {
    const { hook, preview } = setup({ definition: sumOf('a') });
    await settle();
    hook.rerender({ definition: sumOf('b'), now: () => new Date(2026, 1, 1) });
    await settle();

    expect(preview.mock.calls.at(-1)?.[0].timeRange).toEqual(LAST_MONTH);
  });
});
