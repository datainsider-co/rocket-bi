import { useMemo } from 'react';
import { isGroupedTable } from '@/core/chart-builder/formatterColumns';
import { asArray } from '@/core/json/json';
import type { VisualizationResponse } from '@/core/query/VisualizationResponse';
import { slicerKind } from '@/features/dashboard/charts/filter/slicerFilter.utils';
import type { ControlEntry } from '@/features/dashboard/controls/controls.utils';
import { useFieldChoices } from '../config-panel/FieldChoicesContext';
import { filterControlKindOf } from './filter/filterTabs.utils';
import { dateFieldChoicesOf } from './number/comparisonTab.utils';
import { formattingChoicesOf } from './table/formattingTabs.utils';
import { hasCollapseTab } from './table/tableTabs.utils';
import { DrilldownSettingsView } from './DrilldownSettingsView';
import { FilterSettingsView } from './FilterSettingsView';
import { NumberSettingsView } from './NumberSettingsView';
import { ParliamentSettingsView } from './ParliamentSettingsView';
import { PieSettingsView } from './PieSettingsView';
import { PointSettingsView } from './PointSettingsView';
import { SeriesSettingsView } from './SeriesSettingsView';
import { StackedSettingsView } from './StackedSettingsView';
import { seriesResponseOf, settingsKindOf } from './settingsPanel.utils';
import { TableSettingsView } from './TableSettingsView';
import { axisTitlesOf, seriesChoicesOf } from './tabs/seriesTabs.utils';
import { useChartSettings } from './useChartSettings';
import { WordCloudSettingsView } from './WordCloudSettingsView';
import { useFilterDefault } from './useFilterDefault';
import '@/shared/settings/Settings.css';

interface SettingsPanelProps {
  /** The preview's data, for the settings that list its series. */
  response: VisualizationResponse | undefined;
  themeColors: readonly string[];
  /** A filter's selection in the preview, which can become its default value. */
  filterEntry?: ControlEntry;
}

/** The builder's Settings tab (v1 `ChartSettingModal`): the chart's viz options, by chart type. */
export function SettingsPanel({ response, themeColors, filterEntry }: SettingsPanelProps) {
  const { chartType, setting, viz, onChange } = useChartSettings();
  const seriesResponse = seriesResponseOf(response);
  const series = useMemo(() => seriesChoicesOf(seriesResponse), [seriesResponse]);
  const axisTitles = useMemo(() => axisTitlesOf(setting), [setting]);
  const defaultValue = useFilterDefault(setting, viz, filterEntry, onChange);
  const tables = useFieldChoices();
  const dateFields = useMemo(() => dateFieldChoicesOf(tables), [tables]);
  const columns = useMemo(() => formattingChoicesOf(chartType, setting ?? {}), [chartType, setting]);
  const tab = { viz, onChange, chartType };

  const filterKind = filterControlKindOf(chartType);
  const panels = () => {
    switch (settingsKindOf(chartType)) {
      case 'series':
        return <SeriesSettingsView {...tab} series={series} axisTitles={axisTitles} themeColors={themeColors} />;
      case 'stacked':
        return <StackedSettingsView {...tab} response={seriesResponse} series={series} axisTitles={axisTitles} themeColors={themeColors} />;
      case 'point':
        return <PointSettingsView {...tab} axisTitles={axisTitles} themeColors={themeColors} />;
      case 'pie':
        return <PieSettingsView {...tab} themeColors={themeColors} />;
      case 'parliament':
        return <ParliamentSettingsView {...tab} themeColors={themeColors} />;
      case 'wordCloud':
        return <WordCloudSettingsView {...tab} themeColors={themeColors} />;
      case 'drilldown':
        return <DrilldownSettingsView {...tab} themeColors={themeColors} />;
      case 'number':
        return <NumberSettingsView {...tab} dateFields={dateFields} />;
      case 'table':
        return <TableSettingsView {...tab} columns={columns} collapsible={hasCollapseTab(chartType, setting)} tables={tables} grouped={isGroupedTable(setting ?? {}) ?? false} />;
      case 'filter':
        return (
          filterKind && (
            <FilterSettingsView
              {...tab}
              kind={filterKind}
              hasStep={setting !== undefined && slicerKind(setting) !== 'date'}
              dynamic={filterKind === 'slicer' && asArray(setting?.['values']).length === 0}
              defaultValue={defaultValue}
            />
          )
        );
      default:
        return <p className="chart-settings__none">The chart&apos;s settings are not available yet.</p>;
    }
  };
  return <div className="chart-settings">{panels()}</div>;
}
