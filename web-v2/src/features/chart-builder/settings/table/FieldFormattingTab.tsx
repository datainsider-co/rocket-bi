import { useState } from 'react';
import { DISPLAY_UNITS, PRECISIONS } from '../settingOptions';
import { boolAt, numberAt, textAt } from '../vizValue.utils';
import { AlignSetting } from '@/shared/settings/fields/AlignSetting';
import { ColorSetting } from '@/shared/settings/fields/ColorSetting';
import { RevertButton } from '@/shared/settings/fields/RevertButton';
import { SelectSetting } from '@/shared/settings/fields/SelectSetting';
import { ToggleSetting } from '@/shared/settings/fields/ToggleSetting';
import type { TabProps } from '../tabs/tabProps';
import { FIELD_DEFAULTS as D, fieldApplyChanges, fieldFormattingRevert, fieldPath, type ColumnChoice } from './formattingTabs.utils';

interface FieldFormattingTabProps extends TabProps {
  columns: readonly ColumnChoice[];
  /** Whether the table has a total row (a pivot table's), which v1 offered on every table. */
  totals: boolean;
}

/**
 * v1 `FieldFormattingTab`: one column's colors and alignment, on its header, values and / or total, and its own number
 * format.
 */
export function FieldFormattingTab({ viz, onChange, columns, totals }: FieldFormattingTabProps) {
  const [picked, setPicked] = useState<string>();
  const column = columns.find(choice => choice.value === picked) ?? columns[0];
  if (!column) return null;
  const key = column.value;
  const set = (path: string) => (value: unknown) => onChange({ [fieldPath(key, path)]: value });
  const tableUnit = textAt(viz, 'plotOptions.table.dataLabels.displayUnit', 'none');
  return (
    <div className="settings-stack">
      <SelectSetting label="Select field" options={columns} value={key} onChange={setPicked} />
      <div className="settings-row settings-row--end">
        <ColorSetting label="Font color" value={textAt(viz, fieldPath(key, 'style.color'), D.color)} onChange={set('style.color')} />
        <ColorSetting label="Background color" value={textAt(viz, fieldPath(key, 'backgroundColor'), D.backgroundColor)} onChange={set('backgroundColor')} />
        <AlignSetting label="Alignment" value={textAt(viz, fieldPath(key, 'align'), D.align)} onChange={set('align')} />
      </div>
      <ToggleSetting label="Apply to header" value={boolAt(viz, fieldPath(key, 'applyHeader'), false)} onChange={enabled => onChange(fieldApplyChanges(viz, key, 'applyHeader', enabled))} />
      <ToggleSetting label="Apply to values" value={boolAt(viz, fieldPath(key, 'applyValues'), false)} onChange={enabled => onChange(fieldApplyChanges(viz, key, 'applyValues', enabled))} />
      {totals && <ToggleSetting label="Apply to total" value={boolAt(viz, fieldPath(key, 'applyTotals'), false)} onChange={enabled => onChange(fieldApplyChanges(viz, key, 'applyTotals', enabled))} />}
      <div className="settings-row">
        <SelectSetting className="flex-1" label="Display unit" options={DISPLAY_UNITS} value={textAt(viz, fieldPath(key, 'displayUnit'), tableUnit)} onChange={set('displayUnit')} />
        <SelectSetting className="w-24" label="Precision" options={PRECISIONS} value={numberAt(viz, fieldPath(key, 'precision'), numberAt(viz, 'precision', D.precision))} onChange={set('precision')} />
      </div>
      <RevertButton onRevert={() => onChange(fieldFormattingRevert(key))} />
    </div>
  );
}
