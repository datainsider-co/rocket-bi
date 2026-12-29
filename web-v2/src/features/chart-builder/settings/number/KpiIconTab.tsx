import { boolAt, textAt } from '../vizValue.utils';
import { ColorSetting } from '@/shared/settings/fields/ColorSetting';
import { RevertButton } from '@/shared/settings/fields/RevertButton';
import { SelectSetting } from '@/shared/settings/fields/SelectSetting';
import { ToggleSetting } from '@/shared/settings/fields/ToggleSetting';
import type { TabProps } from '../tabs/tabProps';
import { IconGridView } from './IconGridView';
import { ICON_SHAPES, iconRevert, iconToggle, kpiIconDefaults } from './numberTabs.utils';
import { useRecentIcons } from './useRecentIcons';

/** v1 `IconSettingTab`: the card's icon, its color, shape and background. */
export function KpiIconTab({ viz, onChange }: TabProps) {
  const { recent, add } = useRecentIcons();
  const defaults = kpiIconDefaults(viz);
  const off = !boolAt(viz, 'icon.enabled', false);
  const color = textAt(viz, 'icon.color', defaults.color);
  const background = textAt(viz, 'icon.background', defaults.background);
  const set = (path: string) => (value: string) => onChange({ [`icon.${path}`]: value });
  const pickIcon = (iconClass: string) => {
    set('iconClass')(iconClass);
    add(iconClass);
  };
  return (
    <div className="settings-stack">
      <ToggleSetting label="Show icon" value={!off} onChange={enabled => onChange(iconToggle(enabled, viz))} />
      <IconGridView
        value={textAt(viz, 'icon.iconClass', defaults.iconClass)}
        color={color}
        background={background}
        disabled={off}
        recent={recent}
        onChange={pickIcon}
      />
      <div className="settings-row">
        <ColorSetting className="flex-1" label="Icon color" disabled={off} value={color} onChange={set('color')} />
        <ColorSetting className="flex-1" label="Background" disabled={off} value={background} onChange={set('background')} />
      </div>
      <SelectSetting label="Shape" options={ICON_SHAPES} disabled={off} value={textAt(viz, 'icon.border', defaults.border)} onChange={set('border')} />
      <RevertButton onRevert={() => onChange(iconRevert(viz))} />
    </div>
  );
}
