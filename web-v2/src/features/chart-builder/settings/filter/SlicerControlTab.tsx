import { boolAt, numberAt } from '../vizValue.utils';
import { MAX_COMPARISONS, MIN_COMPARISONS } from '../settingOptions';
import { NumberSetting } from '@/shared/settings/fields/NumberSetting';
import { SelectSetting } from '@/shared/settings/fields/SelectSetting';
import type { TabProps } from '../tabs/tabProps';
import { DefaultValueField, type DefaultValueFieldProps } from './DefaultValueField';
import { slicerStepChanges } from './filterTabs.utils';

interface SlicerControlTabProps extends TabProps {
  /** Numbers and date parts step; dates don't (v1 `isNumberSlicer`). */
  hasStep: boolean;
  defaultValue: DefaultValueFieldProps;
}

/** v1 `SlicerTabControl`: the slider's step, its default range and whether its ends are included. */
export function SlicerControlTab({ viz, onChange, hasStep, defaultValue }: SlicerControlTabProps) {
  const comparison = (path: 'from' | 'to', label: string) => (
    <SelectSetting
      className="flex-1"
      label={label}
      options={path === 'from' ? MIN_COMPARISONS : MAX_COMPARISONS}
      value={String(boolAt(viz, `${path}.equal`, false))}
      onChange={equal => onChange({ [`${path}.equal`]: equal === 'true' })}
    />
  );
  return (
    <div className="settings-stack">
      {hasStep && <NumberSetting className="w-32" label="Step" min={0} value={numberAt(viz, 'step', 1)} onChange={step => onChange(slicerStepChanges(step))} />}
      <DefaultValueField label="Default comparison" {...defaultValue} />
      <div className="settings-row">
        {comparison('from', 'From')}
        {comparison('to', 'To')}
      </div>
    </div>
  );
}
