import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SortOrder, type Sort } from '@/core/listing/Listing';
import type { Metric, MetricStatus } from '@/core/semantic/Metric';
import { SemanticService, type MetricListParams } from '@/core/semantic/SemanticService';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { useDebouncedSearch, type DebouncedSearch } from '@/shared/listing/useDebouncedSearch';
import { useKeepPageInRange } from '@/shared/listing/useKeepPageInRange';
import { useListingState } from '@/shared/listing/useListingState';
import { metricListQueryOptions } from '../metricsQueries';
import { metricListParams, metricsBody, type MetricsBody } from './metricsList.utils';

const SEARCH_DEBOUNCE_MS = 300;

/** The tab decides the sort (`metricListParams`); the shared listing state needs one, which is never sent. */
const UNUSED_SORT: Sort<'name'> = { field: 'name', order: SortOrder.Asc };

const NO_METRICS: readonly Metric[] = [];

export interface MetricsPageData {
  readonly body: MetricsBody;
  readonly error: string;
  readonly metrics: readonly Metric[];
  readonly total: number;
  /** From 1. */
  readonly page: number;
  readonly pageSize: number;
  readonly isFetching: boolean;
}

interface MetricsTable {
  readonly data: MetricsPageData;
  /** What was asked for; it changes with the tab, the page and the search. */
  readonly params: MetricListParams;
  readonly search: DebouncedSearch;
  readonly setPage: (page: number, pageSize: number) => void;
  readonly toFirstPage: () => void;
}

/** One page of the metrics of `tab`, searched once typing pauses. Nothing loads until there is a tab. */
export function useMetricsTable(tab: MetricStatus | undefined): MetricsTable {
  const service = useDi(SemanticService);
  const { state, request, setKeyword, setPage } = useListingState(UNUSED_SORT);
  const search = useDebouncedSearch(setKeyword, SEARCH_DEBOUNCE_MS);
  const params = useMemo(() => metricListParams(tab, request), [tab, request]);
  const query = useQuery({ ...metricListQueryOptions(service, params), enabled: tab !== undefined });
  useKeepPageInRange({ state, setPage }, query.data?.total);

  return {
    data: {
      body: metricsBody(query),
      error: query.isError ? toErrorMessage(query.error) : '',
      metrics: query.data?.data ?? NO_METRICS,
      total: query.data?.total ?? 0,
      page: state.page,
      pageSize: state.pageSize,
      isFetching: query.isFetching
    },
    params,
    search,
    setPage,
    toFirstPage: () => setPage(1, state.pageSize)
  };
}
