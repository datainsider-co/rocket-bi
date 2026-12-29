import { asNumber, asRecord, type JsonObject } from '@/core/json/json';
import { builderDataFromJson, builderDataToJson, type BuilderData } from '@/core/chart-builder/BuilderData';
import { chartTypeInfoOf, defaultFunctionOf, newFunctionData, SORTING_ZONE, type ZoneConfig } from '@/core/chart-builder/chartCatalogue';
import { hasConditionField, newConditionData, newControlCondition, type ConditionData } from '@/core/chart-builder/ConditionData';
import { suggestConfigs } from '@/core/chart-builder/configSuggestion';
import { defaultVizOptions, vizOptionsForType } from '@/core/chart-builder/defaultVizOptions';
import { convertFunctions } from '@/core/chart-builder/functionConvertor';
import { withOptions } from '@/core/chart-builder/formatterColumns';
import { SortType, type FunctionData } from '@/core/chart-builder/FunctionData';
import { isSameFieldKind } from '@/core/chart-builder/functions';
import { formattedItemsOf, optionsAfterConvert, optionsAfterRemove } from '@/core/chart-builder/optionCleanup';
import { buildSetting } from '@/core/chart-builder/querySetting';
import { applyVizChanges, type VizChanges } from '@/core/chart-builder/vizChanges';
import { vizKey } from '@/core/query/vizOptions';
import type { TableSchema } from '@/core/schema/SchemaService';
import { applyDrop, type DropAction } from '@/shared/field-dnd/fieldDnd.utils';
import { formattingsAfterFieldChange, formattingsAfterFunctionChange, formattingsAfterTableChange } from './formattingSync.utils';
import { syncTableFields, type TableRef } from './tableSync.utils';

type Configs = Readonly<Record<string, readonly FunctionData[]>>;

/** The zones' items and the viz options as they were after the last zone edit (v1 `ConfigBuilderStore.latestState`). */
interface LatestEdit {
  readonly chartType: string;
  readonly configs: Configs;
  readonly options: JsonObject;
}

export interface BuilderState {
  readonly data: BuilderData;
  /** The chart's viz options, stored shape (`setting.options`). */
  readonly options: JsonObject;
  /**
   * The edited chart's setting as stored. It stays the chart's setting until the user changes a zone, a filter or the
   * chart type, so a chart without builder data (made by hand or by an old version) opens and saves unchanged.
   */
  readonly storedSetting?: JsonObject;
  readonly touched: boolean;
  /** Switching back to this chart type gives these zones back as they were. */
  readonly latest?: LatestEdit;
}

/** A column dropped from the field tree, or a chart control dropped as a field (with its `dynamicFunction`). */
export interface DroppedField {
  readonly field: JsonObject;
  readonly columnName: string;
  readonly tableName: string;
  readonly isNested?: boolean;
  readonly dynamicFunction?: JsonObject;
}

/** Where a condition sits: its group and its index there. */
export interface ConditionAt {
  readonly groupId: number;
  readonly index: number;
}

export type BuilderAction =
  | { type: 'chartType'; chartType: string }
  /** A drop resolved by `shared/field-dnd`; `field` is the column for drops from the field tree. */
  | { type: 'drop'; drop: DropAction; field?: DroppedField }
  /** An item changed from its menu (function, sorting, name, top N); matched by id. */
  | { type: 'updateItem'; zone: string; item: FunctionData }
  | { type: 'removeItem'; zone: string; id: number }
  /** Another column picked for an item (v1 `ConfigDraggable.handleChangeField`). */
  | { type: 'changeItemField'; zone: string; id: number; field: DroppedField }
  /**
   * A field, or a chart control to take values from, dropped into the Filter zone: into the and-group `groupId` at
   * `index` (default last), or a new or-group.
   */
  | { type: 'addCondition'; field: DroppedField; groupId?: number; index?: number }
  /** A condition dragged to `index` of the and-group `groupId`, or into a new or-group. */
  | { type: 'moveCondition'; from: ConditionAt; to: { groupId?: number; index: number } }
  | { type: 'updateCondition'; condition: ConditionData }
  | { type: 'removeCondition'; groupId: number; id: number }
  /** Another column picked for a condition (v1 `FilterItem.handleOnChangedField`). */
  | { type: 'changeConditionField'; groupId: number; id: number; field: DroppedField }
  /** Edits from the Settings tab. */
  | { type: 'vizChanges'; changes: VizChanges }
  /** `table` changed in the schema (`schema` is its new state, none once dropped): see `tableSyncOf`. */
  | { type: 'syncTable'; table: TableRef; schema?: TableSchema };

/** A builder for a new chart of `chartType` (v1 `ConfigBuilderStore.initDefaultState` + `setItemSelected`). */
export function newBuilderState(chartType: string): BuilderState {
  return { data: { chartType, configs: {}, filters: {} }, options: defaultVizOptions(chartType) ?? {}, touched: true };
}

/** A builder for a stored chart widget (v1 `ConfigBuilderStore.init`). */
export function builderStateOf(widget: JsonObject): BuilderState {
  const data = builderDataFromJson(widget['extra_data']);
  const setting = asRecord(widget['setting']);
  const options = asRecord(setting['options']);
  return { data, options, storedSetting: setting, touched: false, latest: { chartType: data.chartType, configs: data.configs, options } };
}

function zonesOf(chartType: string): ZoneConfig[] {
  return [...(chartTypeInfoOf(chartType)?.zones ?? []), SORTING_ZONE];
}

const idsOf = (items: readonly { id: number }[]) => items.map(item => item.id);

function withoutKey<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([current]) => current !== key));
}

/** One more than the largest id in use, so ids never clash (v1 picked random ones). */
function nextId(ids: readonly number[]): number {
  return Math.max(0, ...ids) + 1;
}

function withConfigs(state: BuilderState, configs: Configs): BuilderState {
  const data = { ...state.data, configs };
  return { ...state, data, touched: true, latest: { chartType: data.chartType, configs, options: state.options } };
}

/** v1 `ConfigBuilderStore.changeConfig`: back to the latest edit of that type, otherwise the zones moved across. */
function changeChartType(state: BuilderState, chartType: string): BuilderState {
  const { latest } = state;
  const info = chartTypeInfoOf(chartType);
  if (!info || chartType === state.data.chartType) return state;
  if (latest?.chartType === chartType) {
    return { ...state, data: { ...state.data, chartType, configs: latest.configs }, options: latest.options, touched: true };
  }
  const configs = latest ? suggestConfigs(info, latest.configs) : {};
  const options = vizOptionsForType(chartType, state.options) ?? state.options;
  return { ...state, data: { ...state.data, chartType, configs }, options, touched: true };
}

/**
 * A field dropped onto an item, in its place (v1 `ConfigDraggable.handleReplaceFunction`): it keeps the item's id, and its
 * function while the field is the same kind of column.
 */
function replacingItem(created: FunctionData, replaced: FunctionData): FunctionData {
  if (!isSameFieldKind(replaced.field, created.field)) return { ...created, id: replaced.id };
  return { ...created, id: replaced.id, functionFamily: replaced.functionFamily, functionType: replaced.functionType, displayAsColumn: replaced.displayAsColumn };
}

/** Where an item lands in another zone (v1 `FunctionNodeBuilder` without a new family): a new id, the zone's sorting. */
function movedItem(item: FunctionData, zoneId: string, id: number): FunctionData {
  return { ...item, id, displayAsColumn: false, sorting: zoneId === SORTING_ZONE.key ? SortType.Ascending : SortType.Unsorted };
}

const NO_FIELD: DroppedField = { field: {}, columnName: '', tableName: '' };

/** The zone a drop puts an item into. */
function targetZoneOf(action: DropAction): string {
  return action.type === 'transfer' ? action.to.zoneId : action.zoneId;
}

function drop(state: BuilderState, action: DropAction, field: DroppedField | undefined): BuilderState {
  const { configs, chartType } = state.data;
  const zones = zonesOf(chartType);
  const zone = zones.find(item => item.key === targetZoneOf(action));
  const fromTree = action.type === 'insert' || action.type === 'replace';
  if (!zone || (fromTree && !field)) return state;
  const lists = Object.fromEntries(zones.map(item => [item.key, configs[item.key] ?? []]));
  const id = nextId(idsOf(Object.values(configs).flat()));
  // Only drops from the tree create an item, and those have their field (checked above).
  const created = newFunctionData({ ...(field ?? NO_FIELD), id, zone });
  const dropped = applyDrop<FunctionData>(lists, action, {
    fromExternal: (_zoneId, replaced) => (replaced ? replacingItem(created, replaced) : created),
    fromZone: (item, zoneId) => movedItem(item, zoneId, id)
  });
  if (dropped === lists) return state;
  const changed = Object.fromEntries(Object.entries(dropped).filter(([key, items]) => items !== lists[key]));
  const next = { ...configs, ...changed };
  return withConfigs(action.type === 'replace' ? withFieldChange(state, zone.key, action.index, next) : state, next);
}

/** The state with its options following the item at `index` of `zone`, now on another field; `configs` are the new zones. */
function withFieldChange(state: BuilderState, zone: string, index: number, configs: Configs): BuilderState {
  const previous = state.data.configs[zone]?.[index];
  const changed = configs[zone]?.[index];
  if (!previous || !changed) return state;
  return { ...state, options: formattingsAfterFieldChange(state.data.chartType, zone, state.options, { previous, changed, before: state.data.configs, after: configs }) };
}

function updateItem(state: BuilderState, zone: string, item: FunctionData): BuilderState {
  const { configs, chartType } = state.data;
  const items = configs[zone] ?? [];
  const previous = items.find(current => current.id === item.id);
  if (!previous) return state;
  const updated = { ...configs, [zone]: items.map(current => (current.id === item.id ? item : current)) };
  const converted = convertFunctions(chartType, zone, updated, item, previous);
  const options = converted === updated ? state.options : optionsAfterConvert(chartType, state.options);
  return withConfigs({ ...state, options: formattingsAfterFunctionChange(chartType, options, configs, converted) }, converted);
}

/** The item leaves its zone, and the options what belonged to it (v1 `ConfigBuilderStore.onFunctionRemoved`). */
function removeItem(state: BuilderState, zone: string, id: number): BuilderState {
  const items = state.data.configs[zone];
  const removed = items?.find(item => item.id === id);
  if (!items || !removed) return state;
  const configs = { ...state.data.configs, [zone]: items.filter(item => item.id !== id) };
  return withConfigs({ ...state, options: optionsAfterRemove(state.data.chartType, zone, state.options, removed, configs) }, configs);
}

/**
 * The item on another column: its name and field follow the column, its function stays while the column is the same
 * kind, else it takes the zone's default.
 */
function changeItemField(state: BuilderState, zone: string, id: number, dropped: DroppedField): BuilderState {
  const items = state.data.configs[zone];
  const item = items?.find(current => current.id === id);
  if (!items || !item) return state;
  const { family, type } = isSameFieldKind(item.field, dropped.field)
    ? { family: item.functionFamily, type: item.functionType }
    : defaultFunctionOf(dropped.field, zonesOf(state.data.chartType).find(config => config.key === zone));
  const { dynamicFunction: _previous, ...rest } = item;
  const changed: FunctionData = {
    ...rest,
    field: dropped.field,
    name: dropped.columnName,
    columnName: dropped.columnName,
    tableName: dropped.tableName,
    isNested: dropped.isNested ?? false,
    functionFamily: family,
    functionType: type,
    ...(dropped.dynamicFunction && { dynamicFunction: dropped.dynamicFunction })
  };
  const configs = { ...state.data.configs, [zone]: items.map(current => (current.id === id ? changed : current)) };
  return withConfigs(withFieldChange(state, zone, items.indexOf(item), configs), configs);
}

function withFilters(state: BuilderState, filters: BuilderData['filters']): BuilderState {
  return { ...state, data: { ...state.data, filters }, touched: true };
}

const groupIdsOf = (filters: BuilderData['filters']) => Object.values(filters).flat().map(condition => condition.groupId);

function addCondition(state: BuilderState, field: DroppedField, groupId: number | undefined, index: number | undefined): BuilderState {
  const { filters } = state.data;
  const group = groupId ?? nextId(groupIdsOf(filters));
  const ids = { id: nextId(idsOf(Object.values(filters).flat())), groupId: group };
  const condition = field.dynamicFunction ? newControlCondition({ ...ids, controlId: asNumber(field.dynamicFunction['id']) }) : newConditionData({ ...field, ...ids });
  const conditions = filters[group] ?? [];
  return withFilters(state, { ...filters, [group]: conditions.toSpliced(index ?? conditions.length, 0, condition) });
}

/**
 * v1 `FilterDraggable` drags between groups: the condition leaves its group (an empty group goes) for another group or
 * a new one, keeping its id. In its own group, `to.index` is counted without it.
 */
function moveCondition(state: BuilderState, from: ConditionAt, to: { groupId?: number; index: number }): BuilderState {
  const { filters } = state.data;
  const source = filters[from.groupId];
  const condition = source?.[from.index];
  if (!source || !condition) return state;
  const groupId = to.groupId ?? nextId(groupIdsOf(filters));
  const rest = source.toSpliced(from.index, 1);
  const left = rest.length > 0 ? { ...filters, [from.groupId]: rest } : withoutKey(filters, String(from.groupId));
  const target = left[groupId] ?? [];
  return withFilters(state, { ...left, [groupId]: target.toSpliced(to.index, 0, { ...condition, groupId }) });
}

/** v1 `ConfigBuilderStore.updateFilter`: replaces the condition in its group, adds it when it isn't there. */
function updateCondition(state: BuilderState, condition: ConditionData): BuilderState {
  const { filters } = state.data;
  const group = filters[condition.groupId] ?? [];
  const exists = group.some(current => current.id === condition.id);
  const next = exists ? group.map(current => (current.id === condition.id ? condition : current)) : [...group, condition];
  return withFilters(state, { ...filters, [condition.groupId]: next });
}

/**
 * The condition on another column: it keeps its condition and values while the column is the same kind, else it
 * starts over as a field just dropped (v1 `ChartUtils.setDefaultValue`), still on its chart control if it has one.
 */
function conditionOnField(condition: ConditionData, dropped: DroppedField): ConditionData {
  // `isSameFieldKind` takes a missing field for a number.
  if (hasConditionField(condition) && isSameFieldKind(condition.field, dropped.field)) {
    return { ...condition, field: dropped.field, columnName: dropped.columnName, tableName: dropped.tableName, isNested: dropped.isNested ?? false };
  }
  const { id, groupId, controlId } = condition;
  return { ...newConditionData({ ...dropped, id, groupId }), ...(controlId !== undefined && { controlId }) };
}

function changeConditionField(state: BuilderState, groupId: number, id: number, dropped: DroppedField): BuilderState {
  const condition = state.data.filters[groupId]?.find(current => current.id === id);
  return condition ? updateCondition(state, conditionOnField(condition, dropped)) : state;
}

/** v1 `ConfigBuilderStore.removeFilter`: an empty group goes too. */
function removeCondition(state: BuilderState, groupId: number, id: number): BuilderState {
  const { filters } = state.data;
  const group = filters[groupId];
  if (!group?.some(condition => condition.id === id)) return state;
  const rest = group.filter(condition => condition.id !== id);
  return withFilters(state, rest.length > 0 ? { ...filters, [groupId]: rest } : withoutKey(filters, String(groupId)));
}

/** The options, and those switching back to the latest chart type gives, without formattings on a field that is gone. */
function syncOptions(state: BuilderState, table: TableRef, schema: TableSchema | undefined) {
  const { options, switchedOff } = formattingsAfterTableChange(state.options, table, schema);
  const { latest } = state;
  // The two are the same object until the chart type changes, and stay so.
  const latestOptions = latest && (latest.options === state.options ? options : formattingsAfterTableChange(latest.options, table, schema).options);
  const same = options === state.options && latestOptions === latest?.options;
  return { state: same ? state : { ...state, options, ...(latest && latestOptions && { latest: { ...latest, options: latestOptions } }) }, switchedOff };
}

/** How many formattings switched off are of columns the chart still shows; of all, without zones to tell (no builder data). */
function countShown(switchedOff: readonly string[], chartType: string, before: Configs, after: Configs): number {
  if (formattedItemsOf(chartType, before).length === 0) return switchedOff.length;
  const shown = new Set(formattedItemsOf(chartType, after).map(item => vizKey(item.name)));
  return switchedOff.filter(key => shown.has(key)).length;
}

/**
 * The builder after `table` changed in the schema (see `syncTableFields` and `formattingsAfterTableChange`), and how many
 * items, conditions and formattings lost their field. The options alone changing leaves an unedited chart on its stored
 * setting. Gives `state` itself when nothing changed.
 */
export function tableSyncOf(state: BuilderState, table: TableRef, schema: TableSchema | undefined): { state: BuilderState; removed: number } {
  const { data, removed } = syncTableFields(state.data, table, schema);
  const { state: formatted, switchedOff } = syncOptions(state, table, schema);
  const zoned = data.configs === state.data.configs ? formatted : withConfigs(formatted, data.configs);
  return {
    state: data.filters === state.data.filters ? zoned : withFilters(zoned, data.filters),
    removed: removed + countShown(switchedOff, state.data.chartType, state.data.configs, data.configs)
  };
}

export function builderReducer(state: BuilderState, action: BuilderAction): BuilderState {
  switch (action.type) {
    case 'chartType':
      return changeChartType(state, action.chartType);
    case 'drop':
      return drop(state, action.drop, action.field);
    case 'updateItem':
      return updateItem(state, action.zone, action.item);
    case 'removeItem':
      return removeItem(state, action.zone, action.id);
    case 'changeItemField':
      return changeItemField(state, action.zone, action.id, action.field);
    case 'addCondition':
      return addCondition(state, action.field, action.groupId, action.index);
    case 'moveCondition':
      return moveCondition(state, action.from, action.to);
    case 'updateCondition':
      return updateCondition(state, action.condition);
    case 'removeCondition':
      return removeCondition(state, action.groupId, action.id);
    case 'changeConditionField':
      return changeConditionField(state, action.groupId, action.id, action.field);
    case 'vizChanges':
      return { ...state, options: applyVizChanges(state.options, action.changes) };
    case 'syncTable':
      return tableSyncOf(state, action.table, action.schema).state;
  }
}

/**
 * What the setting is built from. Slicer, date select and input filters have no Sorting or Filter zone: v1 still
 * applied the sorts and filters left from another chart type, which the user could neither see nor remove.
 */
function visibleData(data: BuilderData): BuilderData {
  if (chartTypeInfoOf(data.chartType)?.extraZones !== false) return data;
  return { ...data, configs: withoutKey(data.configs, SORTING_ZONE.key), filters: {} };
}

/**
 * The chart's setting: the stored one until the user changes the zones, the filters or the type, else the one the
 * zones build (`undefined` while they are not filled). The viz options are always the builder's, and so are the
 * formatters a table queries for its conditional formatting.
 */
export function builderSettingOf(state: BuilderState, sqlQueryOf?: (viewName: string) => string | undefined): JsonObject | undefined {
  if (!state.touched && state.storedSetting) return withOptions(state.storedSetting, state.options);
  return buildSetting(visibleData(state.data), { options: state.options, sqlQueryOf });
}

/** The builder's keys of the chart's `extra_data`, to merge over the stored ones when saving. */
export function builderExtraDataOf(state: BuilderState): JsonObject {
  return builderDataToJson(state.data);
}
