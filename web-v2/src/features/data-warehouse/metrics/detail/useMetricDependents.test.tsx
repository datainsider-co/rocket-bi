import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { DiProvider } from '@/app/di/DiContext';
import { createQueryClient } from '@/app/queryClient';
import { createContainer } from '@/core/di/Container';
import { SemanticService } from '@/core/semantic/SemanticService';
import { fakeSemanticService } from '../testing';
import { metricKeys } from '../metricsQueries';
import { useMetricDependents } from './useMetricDependents';

/** The app's own query client, whose answers count as fresh for a while, with an answer just read. */
function setup() {
  const service = fakeSemanticService();
  const queryClient = createQueryClient();
  queryClient.setQueryData(metricKeys.usage(7), []);
  queryClient.setQueryData(metricKeys.ratios(7), []);
  const container = createContainer([di => di.bindValue(SemanticService, service)]);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DiProvider container={container}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </DiProvider>
  );
  return { service, wrapper };
}

describe('useMetricDependents', () => {
  it('takes what was just read', () => {
    const { service, wrapper } = setup();
    const { result } = renderHook(() => useMetricDependents(7), { wrapper });

    expect(result.current).toMatchObject({ usages: [], ratios: [], isFetching: false });
    expect(service.usage).not.toHaveBeenCalled();
  });

  it('asks again when fresh answers are needed, and says so from the first render', async () => {
    const { service, wrapper } = setup();
    const { result } = renderHook(() => useMetricDependents(7, { fresh: true }), { wrapper });

    expect(result.current.isFetching).toBe(true);
    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(service.usage).toHaveBeenCalledOnce();
    expect(service.ratiosUsing).toHaveBeenCalledOnce();
  });
});
