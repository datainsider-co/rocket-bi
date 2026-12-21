import { useState } from 'react';
import type { Metric } from '@/core/semantic/Metric';
import type { MetricListParams } from '@/core/semantic/SemanticService';
import { selectedOnPage } from '@/shared/listing/listing.utils';
import { certifiableIds } from './metricsList.utils';

export interface MetricSelection {
  readonly selectedIds: readonly number[];
  readonly onChange: (ids: number[]) => void;
}

interface Picked {
  /** The page of metrics they were picked on. */
  readonly page: string;
  readonly ids: readonly number[];
}

/**
 * The metrics picked to be certified. They belong to the page they were picked on: another tab, page, page size or
 * search drops them, and so does a reload for those it no longer shows as certifiable. What is certified is thus always
 * on screen, checked.
 */
export function useMetricSelection(metrics: readonly Metric[], params: MetricListParams) {
  const page = JSON.stringify(params);
  const [picked, setPicked] = useState<Picked>({ page, ids: [] });
  if (picked.page !== page) setPicked({ page, ids: [] });

  const selection: MetricSelection = {
    selectedIds: selectedOnPage(picked.ids, certifiableIds(metrics)),
    onChange: ids => setPicked({ page, ids })
  };
  const drop = (ids: readonly number[]) =>
    setPicked(current => ({ ...current, ids: current.ids.filter(id => !ids.includes(id)) }));
  return { selection, drop };
}
