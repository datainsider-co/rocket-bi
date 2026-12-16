import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { AppProviders } from '@/app/AppProviders';
import { createContainer } from '@/core/di/Container';
import type { JsonObject } from '@/core/json/json';
import { definitionOf } from '@/core/semantic/MetricDefinition';
import { SemanticService } from '@/core/semantic/SemanticService';
import { lastFullMonth } from '../metrics.utils';
import { definitionJson, fakeSemanticService } from '../testing';
import { MetricPreviewPanel } from './MetricPreviewPanel';

const result = (value: unknown) => ({ headers: ['preview'], records: [[value]] });
const aDefinition = (overrides: JsonObject = {}) => definitionOf(definitionJson(overrides));
const LAST_MONTH = lastFullMonth(new Date());

interface Answers {
  preview?: SemanticService['preview'];
  running?: unknown;
}

function renderPanel(props: Parameters<typeof MetricPreviewPanel>[0], { preview = async () => result(110), running }: Answers = {}) {
  const service = fakeSemanticService({ preview: vi.fn<SemanticService['preview']>(preview), query: vi.fn<SemanticService['query']>(async () => result(running)) });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = createContainer([di => di.bindValue(SemanticService, service)]);
  const panel = (next: typeof props) => (
    <AppProviders queryClient={queryClient} container={container}>
      <MetricPreviewPanel {...next} />
    </AppProviders>
  );
  const { rerender } = render(panel(props));
  return { service, rerender: (next: typeof props) => rerender(panel(next)) };
}

describe('MetricPreviewPanel', () => {
  it('asks for the formula first', () => {
    const { service } = renderPanel({});

    expect(screen.getByText('Complete the definition to see a preview')).toBeInTheDocument();
    expect(service.preview).not.toHaveBeenCalled();
  });

  it('shows the last full month and a chart of the six months', async () => {
    renderPanel({ definition: aDefinition(), format: 'currency:USD' });

    expect(await screen.findByText('$110.00')).toHaveTextContent(`$110.00 ${LAST_MONTH.label}`);
    const chart = screen.getByRole('figure', { name: /^Value by month: / });
    expect(chart).toHaveAccessibleName(expect.stringContaining(`${LAST_MONTH.label} $110.00`));
    expect(screen.queryByText('Running')).not.toBeInTheDocument();
  });

  it('puts the running value beside the new one, with the change', async () => {
    renderPanel({ definition: aDefinition(), runningMetricId: 7 }, { running: 100 });

    expect(await screen.findByText('+10%')).toBeInTheDocument();
    expect(screen.getAllByRole('term').map(term => term.textContent)).toEqual(['Running', 'After this change']);
    const [current, next] = screen.getAllByRole('definition');
    expect(current).toHaveTextContent(`100 ${LAST_MONTH.label}`);
    expect(next).toHaveTextContent(`110 ${LAST_MONTH.label}+10%`);
  });

  it.each([0, null])('gives no change from a running value of %s', async running => {
    renderPanel({ definition: aDefinition({ time_field: undefined }), runningMetricId: 7 }, { running });

    expect(await screen.findByText(running === 0 ? '0' : '—')).toBeInTheDocument();
    expect(screen.getByText('110')).toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it("shows the server's message once when every month fails", async () => {
    renderPanel({ definition: aDefinition() }, { preview: () => Promise.reject(new Error('table sales.nope not found')) });

    expect(await screen.findAllByText('table sales.nope not found')).toHaveLength(1);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('figure', { name: /^Value by month/ })).not.toBeInTheDocument();
  });

  it('keeps the months that were answered when the last one fails', async () => {
    renderPanel(
      { definition: aDefinition() },
      { preview: async ({ timeRange }) => (timeRange?.from === LAST_MONTH.from ? Promise.reject(new Error('timed out')) : result(8)) }
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('timed out');
    expect(alert).toHaveTextContent(`No value for ${LAST_MONTH.label}`);
    expect(screen.getByRole('figure', { name: /^Value by month/ })).toHaveAccessibleName(expect.stringContaining(`${LAST_MONTH.label} no value`));
  });

  it('says so when no month has data, instead of an empty chart', async () => {
    renderPanel({ definition: aDefinition() }, { preview: async () => result(null) });

    expect(await screen.findByText('No data in the last 6 months')).toBeInTheDocument();
    expect(screen.queryByRole('figure', { name: /^Value by month/ })).not.toBeInTheDocument();
  });

  it('shows one number over all data without a time field', async () => {
    renderPanel({ definition: aDefinition({ time_field: undefined }) });

    expect(await screen.findByText('110')).toBeInTheDocument();
    expect(screen.getByText('All data')).toBeInTheDocument();
    expect(screen.queryByRole('figure', { name: /^Value by month/ })).not.toBeInTheDocument();
  });

  it('formats again without asking again when only the format changes', async () => {
    const definition = () => aDefinition({ time_field: undefined });
    const { service, rerender } = renderPanel({ definition: definition() });
    await screen.findByText('110');
    rerender({ definition: definition(), format: 'currency:USD' });

    expect(screen.getByText('$110.00')).toBeInTheDocument();
    expect(service.preview).toHaveBeenCalledTimes(1);
  });

  it('marks the old numbers while a new definition is computed', async () => {
    const { rerender } = renderPanel({ definition: aDefinition({ time_field: undefined }) });
    await screen.findByText('110');
    expect(screen.queryByText('Updating…')).not.toBeInTheDocument();
    rerender({ definition: aDefinition({ time_field: undefined, aggregation: 'AVG' }) });

    expect(await screen.findByText('Updating…')).toBeInTheDocument();
    expect(screen.getByText('110')).toBeInTheDocument();
  });
});
