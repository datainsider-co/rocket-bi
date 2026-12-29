import { has } from 'lodash-es';
import type { JsonObject } from '@/core/json/json';
import { vizKey } from '@/core/query/vizOptions';
import { ChartType } from './chartType';
import type { FunctionData } from './FunctionData';
import { applyVizChanges, vizOptionsOf, type VizChanges } from './vizChanges';

type Configs = Readonly<Record<string, readonly FunctionData[]>>;

/** The zones whose columns own formatting, by chart type. The pivot table's Columns zone names no column of its own. */
const FORMATTED_ZONES: Readonly<Partial<Record<string, readonly string[]>>> = {
  [ChartType.Table]: ['columns'],
  [ChartType.CollapseTable]: ['columns'],
  [ChartType.PivotTable]: ['rows', 'values']
};

export function isFormattedZone(chartType: string, zone: string): boolean {
  return FORMATTED_ZONES[chartType]?.includes(zone) ?? false;
}

/** The items whose formatting the chart shows. */
export function formattedItemsOf(chartType: string, configs: Configs): readonly FunctionData[] {
  return (FORMATTED_ZONES[chartType] ?? []).flatMap(zone => configs[zone] ?? []);
}

/** What a chart type's viz options lose when its columns change (v1 `ChartOptionResolver`, `ChartOptionHandler`). */
interface OptionCleanup {
  /** Whether the whole conditional formatting goes when the columns switch between grouping and listing rows. */
  readonly clearOnConvert: boolean;
}

const CLEANUPS: Readonly<Partial<Record<string, OptionCleanup>>> = {
  [ChartType.CollapseTable]: { clearOnConvert: true },
  [ChartType.PivotTable]: { clearOnConvert: false }
};

/** The changes whose path exists, so options without them stay as they are. */
function present(options: JsonObject, changes: VizChanges): VizChanges {
  const viz = vizOptionsOf(options);
  return Object.fromEntries(Object.entries(changes).filter(([path]) => has(viz, path)));
}

function withChanges(options: JsonObject, changes: VizChanges): JsonObject {
  const applied = present(options, changes);
  return Object.keys(applied).length > 0 ? applyVizChanges(options, applied) : options;
}

/** The options without the field formatting and conditional formatting of `name`, unless one of `items` has that name. */
export function withoutUnusedFormatting(options: JsonObject, name: string, items: readonly FunctionData[]): JsonObject {
  const key = vizKey(name);
  if (items.some(item => vizKey(item.name) === key)) return options;
  return withChanges(options, { [`fieldFormatting.${key}`]: undefined, [`conditionalFormatting.${key}`]: undefined });
}

/**
 * The options once `removed` left `zone` (v1 `TableChartOptionHandler` / `PivotTableChartOptionHandler`
 * `.handleFunctionRemoved`): its field formatting and conditional formatting go, unless another column of those zones
 * still has the same name. v1 also cleared them when an item of the Sorting zone was removed, which took the formatting
 * of a column still shown.
 */
export function optionsAfterRemove(chartType: string, zone: string, options: JsonObject, removed: FunctionData, configs: Configs): JsonObject {
  if (!CLEANUPS[chartType] || !isFormattedZone(chartType, zone)) return options;
  return withoutUnusedFormatting(options, removed.name, formattedItemsOf(chartType, configs));
}

/**
 * The options once the columns switched between grouping and listing rows (v1
 * `TableChartOptionHandler.handleFunctionConverted`): the conditional formatting goes, its summarization no longer
 * holds.
 */
export function optionsAfterConvert(chartType: string, options: JsonObject): JsonObject {
  return CLEANUPS[chartType]?.clearOnConvert ? withChanges(options, { conditionalFormatting: undefined }) : options;
}
