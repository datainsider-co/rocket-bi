import { useState } from 'react';
import { ChartType } from '@/core/chart-builder/chartType';
import { SelectSetting } from '@/shared/settings/fields/SelectSetting';
import type { TableNode } from '../../field-tree/fieldTree.utils';
import type { TabProps } from '../tabs/tabProps';
import { boolAt } from '../vizValue.utils';
import { ConditionalFormattingModal } from './ConditionalFormattingModal';
import {
  conditionalPath,
  formattingOf,
  formattingSave,
  formattingToggle,
  initialFormatting,
  isUsableBase,
  type ColumnChoice,
  type FormattingBase,
  type FormattingType
} from './formattingTabs.utils';
import { FormattingRow } from './FormattingRow';

const TYPES: readonly { type: FormattingType; label: string }[] = [
  { type: 'backgroundColor', label: 'Background color' },
  { type: 'color', label: 'Font color' },
  { type: 'dataBar', label: 'Data bars' },
  { type: 'icon', label: 'Icons' }
];

interface ConditionalFormattingTabProps extends TabProps {
  columns: readonly ColumnChoice[];
  chartType: string;
  /** The builder's tables, whose fields a formatting can be based on. */
  tables: readonly TableNode[];
  /** Whether the table's query groups, so that another field is summed up. */
  grouped: boolean;
}

/**
 * v1 `ConditionalFormattingTab`: a column's background, font color, data bars and icons, by its own values or another
 * field's. Data bars draw a column's own numbers only. A column without numbers has no formatting to start from, so
 * its switch opens the dialog and turns on with Save; so does one whose field the chart can't read, as after it was removed.
 */
export function ConditionalFormattingTab({ viz, onChange, columns, chartType, tables, grouped }: ConditionalFormattingTabProps) {
  const [picked, setPicked] = useState<string>();
  const [editing, setEditing] = useState<FormattingType>();
  const column = columns.find(choice => choice.value === picked) ?? columns[0];
  if (!column) return null;
  const base: FormattingBase = { column, grouped, tables, usedBy: chartType === ChartType.Table ? columns : undefined, totals: chartType === ChartType.PivotTable };
  const canTurnOn = (type: FormattingType) => {
    const stored = type === 'dataBar' ? undefined : formattingOf(viz, column.value, type);
    return column.numeric && (!stored || isUsableBase(stored, base));
  };
  const toggle = (type: FormattingType, enabled: boolean) => (enabled && !canTurnOn(type) ? setEditing(type) : onChange(formattingToggle(viz, column, type, enabled)));
  return (
    <div className="settings-stack">
      <SelectSetting label="Select field" options={columns} value={column.value} onChange={setPicked} />
      {TYPES.filter(({ type }) => column.numeric || type !== 'dataBar').map(({ type, label }) => (
        <FormattingRow
          key={type}
          label={label}
          value={boolAt(viz, `${conditionalPath(column.value, type)}.enabled`, false)}
          onToggle={enabled => toggle(type, enabled)}
          onAdvanced={() => setEditing(type)}
        />
      ))}
      {editing && (
        <ConditionalFormattingModal
          type={editing}
          title={`${TYPES.find(item => item.type === editing)?.label} - ${column.name}`}
          initial={formattingOf(viz, column.value, editing) ?? initialFormatting(editing, base)}
          base={base}
          onSave={config => {
            onChange(formattingSave(column, editing, config));
            setEditing(undefined);
          }}
          onCancel={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}
