import type { FunctionData } from '@/core/chart-builder/FunctionData';
import { FORMATTER_TYPES } from '@/core/chart-builder/formatterColumns';
import { functionOf, isSameFieldKind } from '@/core/chart-builder/functions';
import { formattedItemsOf, isFormattedZone, withoutUnusedFormatting } from '@/core/chart-builder/optionCleanup';
import { applyVizChanges, vizOptionsOf } from '@/core/chart-builder/vizChanges';
import { asRecord, asString, isRecord, type JsonObject } from '@/core/json/json';
import { toStoredKeys, vizKey } from '@/core/query/vizOptions';
import type { TableSchema } from '@/core/schema/SchemaService';
import { isSameField } from '@/core/schema/fieldKeys';
import { columnOfField, isFieldOf, type TableRef } from './tableSync.utils';

/**
 * Keeps the conditional formattings in line with the chart's columns. Each holds its own copy of the field it is based
 * on and of the function that reads it, which the table queries (`formatterColumnsOf`). Options are as stored, and come
 * back as they were when nothing changes.
 */

type Configs = Readonly<Record<string, readonly FunctionData[]>>;

/** Gives a formatting, of the column keyed `key`, as it has to be: itself to keep it, `undefined` to drop it. */
type Rewrite = (config: JsonObject, key: string) => JsonObject | undefined;

/** The options with every formatting that can read another field rewritten; data bars always draw the column's own value. */
function withFormattings(options: JsonObject, rewrite: Rewrite): JsonObject {
  const formattings = asRecord(vizOptionsOf(options)['conditionalFormatting']);
  const changes = Object.entries(formattings).flatMap(([key, formatting]) =>
    FORMATTER_TYPES.flatMap(type => {
      const config = asRecord(formatting)[type];
      const next = isRecord(config) ? rewrite(config, key) : config;
      return next === config ? [] : [[`conditionalFormatting.${key}.${type}`, next] as const];
    })
  );
  return changes.length > 0 ? applyVizChanges(options, Object.fromEntries(changes)) : options;
}

const functionClassOf = (item: FunctionData): string => asString(functionOf(item)?.['class_name']);

/** Whether an item of `items` other than `item` has its name, so that the two share their formattings. */
const isShared = (item: FunctionData, items: readonly FunctionData[], by: (other: FunctionData) => boolean): boolean =>
  items.some(other => other.id !== item.id && vizKey(other.name) === vizKey(item.name) && by(other));

/**
 * After items changed function: a formatting on the column's own field by its previous function goes on by the new one,
 * as switching it on stored that function without the user picking it. One picked apart from the column's stays, and so
 * does one that another column of the same name still reads its field by.
 */
export function formattingsAfterFunctionChange(chartType: string, options: JsonObject, before: Configs, after: Configs): JsonObject {
  const previous = new Map(formattedItemsOf(chartType, before).map(item => [item.id, functionClassOf(item)]));
  const items = formattedItemsOf(chartType, after);
  const changed = items
    .map(item => ({ item, key: vizKey(item.name), field: item.field, from: previous.get(item.id) ?? '', to: functionClassOf(item) }))
    .filter(({ from, to }) => from !== '' && to !== '' && from !== to)
    .filter(({ item, from }) => !isShared(item, items, other => isSameField(other.field, item.field) && functionClassOf(other) === from));
  if (changed.length === 0) return options;
  return withFormattings(options, (config, key) => {
    const change = changed.find(({ key: name, field, from }) => name === key && isSameField(config['baseOnField'], field) && config['summarization'] === from);
    return change ? { ...config, summarization: change.to } : config;
  });
}

interface FieldChange {
  readonly previous: FunctionData;
  /** The item in its place, on another field. */
  readonly changed: FunctionData;
  /** The zones before and after the change. */
  readonly before: Configs;
  readonly after: Configs;
}

/**
 * After an item of `zone` took another field. Under a new name, the formatting of a name no column has any more goes: a
 * column that takes the name later would query the old field. So does what a rename left under the new name, which no
 * column had. Under the same name, the formattings on the old field move to the new one and its function, or go when it is
 * another kind of field; those on other fields stay, and all do while another column of the name is on the old field.
 */
export function formattingsAfterFieldChange(chartType: string, zone: string, options: JsonObject, { previous, changed, before, after }: FieldChange): JsonObject {
  if (!isFormattedZone(chartType, zone)) return options;
  const key = vizKey(previous.name);
  const items = formattedItemsOf(chartType, after);
  if (key !== vizKey(changed.name)) {
    return withoutUnusedFormatting(withoutUnusedFormatting(options, previous.name, items), changed.name, formattedItemsOf(chartType, before));
  }
  if (isSameField(previous.field, changed.field) || isShared(changed, items, other => isSameField(other.field, previous.field))) return options;
  const moved = isSameFieldKind(previous.field, changed.field) ? { baseOnField: changed.field, summarization: functionClassOf(changed) } : undefined;
  return withFormattings(options, (config, owner) => {
    if (owner !== key || !isSameField(config['baseOnField'], previous.field)) return config;
    return moved && { ...config, ...moved };
  });
}

export interface FormattingSyncResult {
  readonly options: JsonObject;
  /** The column key (`vizKey`) of each formatting switched off. */
  readonly switchedOff: readonly string[];
}

/**
 * After `table` changed in the schema (`schema` is its new state, `undefined` once dropped): a formatting whose field is
 * gone is switched off, since its query would fail the whole chart. It keeps the field, for its dialog to name.
 */
export function formattingsAfterTableChange(options: JsonObject, table: TableRef, schema: TableSchema | undefined): FormattingSyncResult {
  const switchedOff: string[] = [];
  const synced = withFormattings(options, (config, key) => {
    const field = toStoredKeys(asRecord(config['baseOnField']));
    if (config['enabled'] !== true || !isFieldOf(field, table) || (schema && columnOfField(field, schema))) return config;
    switchedOff.push(key);
    return { ...config, enabled: false };
  });
  return { options: synced, switchedOff };
}
