import { asArray, asRecord, asString, type JsonObject } from '@/core/json/json';
import { SelectSetting } from '@/shared/settings/fields/SelectSetting';
import { BaseFieldForm } from './BaseFieldForm';
import { APPLY_TO, ICON_ALIGNS, ICON_FORMAT_BY, ICON_LAYOUTS } from './formattingOptions';
import { ICON_STYLES, iconStyleRules, invalidRules, withFormatType, withValue, type FormattingBase } from './formattingTabs.utils';
import { RulesForm } from './RulesForm';

interface IconFormatFormProps {
  config: JsonObject;
  base: FormattingBase;
  onChange: (config: JsonObject) => void;
}

/**
 * v1 `IconFormatSetting`: icons by rules, with a style that sets the rules, or the image a field holds the address of;
 * and where they sit.
 */
export function IconFormatForm({ config, base, onChange }: IconFormatFormProps) {
  const formatType = asString(config['formatType'], 'rules');
  const rules = asArray(asRecord(config['rules'])['iconRules']);
  const set = (key: string) => (value: string) => onChange(withValue(config, key, value));
  return (
    <div className="settings-stack">
      <div className="settings-row">
        <SelectSetting className="flex-1" label="Format by" options={ICON_FORMAT_BY} value={formatType} onChange={type => onChange(withFormatType(config, type, base))} />
        {base.totals && <SelectSetting className="flex-1" label="Apply to" options={APPLY_TO} value={asString(config['applyTo'], 'values_only')} onChange={set('applyTo')} />}
      </div>
      <BaseFieldForm config={config} base={base} onChange={onChange} />
      <div className="settings-row">
        <SelectSetting className="flex-1" label="Icon layout" options={ICON_LAYOUTS} value={asString(config['layout'], 'left')} onChange={set('layout')} />
        <SelectSetting className="flex-1" label="Icon alignment" options={ICON_ALIGNS} value={asString(config['align'], 'center')} onChange={set('align')} />
      </div>
      {formatType === 'rules' && (
        <>
          <SelectSetting
            label="Style"
            options={ICON_STYLES}
            value={asString(config['style'], 'default')}
            onChange={style => onChange({ ...config, style, rules: { ...asRecord(config['rules']), iconRules: iconStyleRules(style) } })}
          />
          <RulesForm rules={rules} kind="icon" invalid={invalidRules(rules)} onChange={next => onChange(withValue(config, 'rules.iconRules', next))} />
        </>
      )}
    </div>
  );
}
