import { asArray, asRecord, asString, type JsonObject } from '@/core/json/json';
import { SelectSetting } from '@/shared/settings/fields/SelectSetting';
import { BaseFieldForm } from './BaseFieldForm';
import { APPLY_TO, FORMAT_BY } from './formattingOptions';
import { invalidBounds, invalidRules, withFormatType, withValue, type FormattingBase } from './formattingTabs.utils';
import { RulesForm } from './RulesForm';
import { ScaleForm } from './ScaleForm';

interface ColorFormatFormProps {
  config: JsonObject;
  base: FormattingBase;
  onChange: (config: JsonObject) => void;
}

/** v1 `ColorFormatSetting`: a color scale, rules, or the color a field holds, on the column's own values or another field's. */
export function ColorFormatForm({ config, base, onChange }: ColorFormatFormProps) {
  const formatType = asString(config['formatType'], 'scale');
  const rules = asArray(asRecord(config['rules'])['colorRules']);
  return (
    <div className="settings-stack">
      <div className="settings-row">
        <SelectSetting className="flex-1" label="Format by" options={FORMAT_BY} value={formatType} onChange={type => onChange(withFormatType(config, type, base))} />
        {base.totals && (
          <SelectSetting className="flex-1" label="Apply to" options={APPLY_TO} value={asString(config['applyTo'], 'values_only')} onChange={applyTo => onChange(withValue(config, 'applyTo', applyTo))} />
        )}
      </div>
      <BaseFieldForm config={config} base={base} onChange={onChange} />
      {formatType === 'rules' && <RulesForm rules={rules} kind="color" invalid={invalidRules(rules)} onChange={next => onChange(withValue(config, 'rules.colorRules', next))} />}
      {formatType === 'scale' && (
        <ScaleForm scale={config['scale']} invalid={invalidBounds(asRecord(config['scale']), ['min', 'center', 'max'])} onChange={scale => onChange(withValue(config, 'scale', scale))} />
      )}
    </div>
  );
}
