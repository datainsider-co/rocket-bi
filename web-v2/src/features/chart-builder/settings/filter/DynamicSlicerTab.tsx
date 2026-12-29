import { DateRangeSetting } from '@/shared/settings/fields/DateRangeSetting';
import { NumberSetting } from '@/shared/settings/fields/NumberSetting';
import { ToggleSetting } from '@/shared/settings/fields/ToggleSetting';
import type { TabProps } from '../tabs/tabProps';
import { boolAt, numberAt } from '../vizValue.utils';
import { DefaultValueField, type DefaultValueFieldProps } from './DefaultValueField';
import { slicerDateRangeChanges, slicerDateToggle, slicerMaxChanges, slicerMaxOf, slicerMinChanges, slicerMinOf, slicerStepChanges } from './filterTabs.utils';

interface DynamicSlicerTabProps extends TabProps {
  defaultValue: DefaultValueFieldProps;
}

/** v1 `DynamicSettingTab`: a slicer without a column only drives other charts, so its ends are set here. */
export function DynamicSlicerTab({ viz, onChange, defaultValue }: DynamicSlicerTabProps) {
  const isNumber = boolAt(viz, 'dynamicSettings.isNumber', true);
  const min = slicerMinOf(viz);
  const max = slicerMaxOf(viz);
  return (
    <div className="settings-stack">
      {isNumber && <NumberSetting className="w-32" label="Step" min={0} value={numberAt(viz, 'step', 1)} onChange={step => onChange(slicerStepChanges(step))} />}
      <DefaultValueField label="Default comparison" {...defaultValue} />
      <ToggleSetting label="Use with date" value={!isNumber} onChange={useDate => onChange(slicerDateToggle(useDate, new Date()))} />
      {isNumber ? (
        <div className="settings-row">
          <NumberSetting className="flex-1" label="Min" value={min} onChange={value => onChange(slicerMinChanges(viz, value))} />
          <NumberSetting className="flex-1" label="Max" value={max} onChange={value => onChange(slicerMaxChanges(viz, value))} />
        </div>
      ) : (
        <DateRangeSetting label="Dates" value={[new Date(min), new Date(max)]} onChange={range => onChange(slicerDateRangeChanges(range))} />
      )}
    </div>
  );
}
