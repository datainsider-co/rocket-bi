import { useMemo, useState } from 'react';
import { isEqual } from 'lodash-es';
import type { JsonObject } from '@/core/json/json';
import { widgetFromJson, type ChartWidget } from '@/core/dashboard/Widget';
import { DEFAULT_PAGE_SIZE, pagingOf, type Paging } from '@/core/query/QueryRequest';
import { applyTableSort, type TableSort } from '@/core/query/tableSort';
import { vizFromSetting } from '@/core/query/vizOptions';
import { useKpiTrend } from '@/features/dashboard/chart-data/useKpiTrend';
import { useSubRowQuery } from '@/features/dashboard/chart-data/useSubRowQuery';
import type { KpiParts } from '@/features/dashboard/charts/ChartRenderer';
import { slicerKind, type SlicerKind } from '@/features/dashboard/charts/filter/slicerFilter.utils';
import { kpiDateRangeOf } from '@/features/dashboard/charts/kpi/kpiDateRange.utils';
import { ChartVizClass } from '@/features/dashboard/charts/vizClass';
import { useWidgetData } from '@/features/dashboard/chart-data/useWidgetData';
import { buildChartQuery, isAffectedByFilter } from '@/features/dashboard/controls/chartQuery.utils';
import { defaultControlValues, type ControlEntry } from '@/features/dashboard/controls/controls.utils';
import { useDashboardControls } from '@/features/dashboard/controls/DashboardControlsContext';
import { settingWithoutLook } from './preview.utils';

const FIRST_PAGE: Paging = { from: 0, size: DEFAULT_PAGE_SIZE };

/** A table's page and header sort, for viewing only, and the setting they were picked on (`settingWithoutLook`). */
interface TableView {
  readonly setting: JsonObject;
  readonly paging: Paging;
  readonly sort?: TableSort;
}

/** A filter's picked values, and for a slicer what it held then: numbers mean nothing once it turned to dates. */
interface FilterPick {
  readonly kind: SlicerKind | undefined;
  readonly entry: ControlEntry;
}

/** Stands in while the zones are not filled; never queried. */
const NOTHING: ChartWidget = { kind: 'chart', id: -1, name: '', description: '', json: {}, setting: {} };

function chartOf(json: JsonObject | undefined): ChartWidget | undefined {
  const widget = json && widgetFromJson(json);
  return widget?.kind === 'chart' ? widget : undefined;
}

/**
 * The chart being built, queried like on the dashboard with its current controls and header filters (v1 `VizPanel`,
 * `buildChartQuery`). A filter keeps its own selection here, apart from the dashboard's, starting from its default
 * value. A table's page and sort stay out of the chart, and last until more than its look changes.
 */
export function usePreview(json: JsonObject | undefined, dashboardId: number) {
  const chart = useMemo(() => chartOf(json), [json]);
  const widget = chart ?? NOTHING;
  const { controls, widgets, headerRequests } = useDashboardControls();
  const shown = useMemo(() => settingWithoutLook(widget.setting), [widget.setting]);
  const [tableView, setTableView] = useState<TableView>({ setting: shown, paging: FIRST_PAGE });
  // By content: every edit makes a new setting object.
  const isCurrent = useMemo(() => isEqual(tableView.setting, shown), [tableView.setting, shown]);
  const paging = isCurrent ? tableView.paging : FIRST_PAGE;
  const sort = isCurrent ? tableView.sort : undefined;
  const viewed = useMemo<ChartWidget>(() => ({ ...widget, setting: applyTableSort(widget.setting, sort) }), [widget, sort]);
  const query = useMemo(
    () => buildChartQuery(viewed, controls, widgets, isAffectedByFilter(viewed.setting) ? headerRequests : []),
    [viewed, controls, widgets, headerRequests]
  );
  const data = useWidgetData(widget, { dashboardId, query, paging: pagingOf(widget.setting, paging), enabled: chart !== undefined });
  const trend = useKpiTrend(widget, query, dashboardId);
  const subRows = useSubRowQuery(widget.id, query, dashboardId);
  // The range is only shown here: it is changed in the Date Range tab.
  const dateRange = useMemo(() => kpiDateRangeOf(widget.setting), [widget.setting]);
  const kpi = useMemo<KpiParts>(() => ({ trend, dateRange: dateRange && { value: dateRange } }), [trend, dateRange]);
  const viz = useMemo(() => vizFromSetting(widget.setting), [widget.setting]);
  const kind = viz.className === ChartVizClass.Slicer ? slicerKind(widget.setting) : undefined;
  const [pick, setPick] = useState<FilterPick>();
  const [now] = useState(() => new Date());
  const defaultEntry = useMemo(() => chart && defaultControlValues(chart, now), [chart, now]);

  return {
    chart,
    viz,
    query,
    data,
    kpi,
    table: {
      paging,
      loading: data.isFetching,
      onPageChange: (next: Paging) => setTableView({ setting: shown, paging: next, sort }),
      sort,
      onSortChange: (next: TableSort | undefined) => setTableView({ setting: shown, paging: FIRST_PAGE, sort: next }),
      subRows,
      setting: query.setting
    },
    filter: { entry: pick && pick.kind === kind ? pick.entry : defaultEntry, onChange: (entry: ControlEntry) => setPick({ kind, entry }) },
    /** v1 kept Add disabled while the preview failed. */
    failed: data.isError
  };
}

export type PreviewState = ReturnType<typeof usePreview>;
