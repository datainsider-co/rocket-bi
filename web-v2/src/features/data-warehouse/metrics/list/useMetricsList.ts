import { useNavigate } from 'react-router';
import type { MetricStatus } from '@/core/semantic/Metric';
import type { DebouncedSearch } from '@/shared/listing/useDebouncedSearch';
import { metricPath, NEW_METRIC_PATH } from '../../warehouse.utils';
import { useIsOrgAdmin } from '../useIsOrgAdmin';
import { emptyMetricsText } from './metricsList.utils';
import { useMetricActions } from './useMetricActions';
import { useMetricComponents, type MetricComponents } from './useMetricComponents';
import { useMetricSelection, type MetricSelection } from './useMetricSelection';
import { useMetricsTable, type MetricsPageData } from './useMetricsTable';
import { useMetricTabs, type MetricTabs } from './useMetricTabs';

export interface MetricsTableData extends MetricsPageData {
  /** Why there is no metric, when `body` is `empty`. */
  readonly emptyText: string;
}

export interface MetricsTableHandlers {
  readonly onPageChange: (page: number, pageSize: number) => void;
  readonly onRetry: () => void;
  readonly onOpen: (id: number) => void;
}

/** What only organization admins are offered. */
export interface MetricsAdminControls {
  readonly selection: MetricSelection;
  readonly onCertifySelected: () => void;
  readonly isCertifying: boolean;
  readonly onScan: () => void;
  readonly isScanning: boolean;
  readonly onCreate: () => void;
}

export interface MetricsList {
  readonly tabs: MetricTabs;
  readonly search: DebouncedSearch;
  readonly table: MetricsTableData;
  readonly handlers: MetricsTableHandlers;
  readonly components: MetricComponents;
  /** `undefined` for everyone else. */
  readonly admin: MetricsAdminControls | undefined;
}

/** The metrics page: a tab per status, the page of metrics shown, and what an admin can do with them. */
export function useMetricsList(): MetricsList {
  const isAdmin = useIsOrgAdmin();
  const navigate = useNavigate();
  const tabs = useMetricTabs();
  const { data, params, search, setPage, toFirstPage } = useMetricsTable(tabs.active);
  const components = useMetricComponents(data.metrics);
  const { selection, drop } = useMetricSelection(data.metrics, params);
  const { certify, scan, reload } = useMetricActions();

  const onTabChange = (tab: MetricStatus) => {
    tabs.onChange(tab);
    toFirstPage();
  };
  const { selectedIds } = selection;
  const admin: MetricsAdminControls = {
    selection,
    onCertifySelected: () => certify.mutate(selectedIds, { onSuccess: () => drop(selectedIds) }),
    isCertifying: certify.isPending,
    onScan: () => scan.mutate(),
    isScanning: scan.isPending,
    onCreate: () => void navigate(NEW_METRIC_PATH)
  };
  const emptyText = tabs.active ? emptyMetricsText({ tab: tabs.active, keyword: params.keyword ?? '', counts: tabs.counts, isAdmin }) : '';

  return {
    tabs: { ...tabs, onChange: onTabChange },
    search,
    table: { ...data, emptyText },
    handlers: { onPageChange: setPage, onRetry: reload, onOpen: id => void navigate(metricPath(id)) },
    components,
    admin: isAdmin ? admin : undefined
  };
}
