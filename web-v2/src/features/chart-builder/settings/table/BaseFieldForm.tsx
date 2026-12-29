import { asString, type JsonObject } from '@/core/json/json';
import { fieldKeyOf } from '@/core/schema/fieldKeys';
import { SelectSetting } from '@/shared/settings/fields/SelectSetting';
import { summarizationSetting, withBaseField, withValue, type FormattingBase } from './formattingTabs.utils';

interface BaseFieldFormProps {
  config: JsonObject;
  base: FormattingBase;
  onChange: (config: JsonObject) => void;
}

/** The field whose values format the column, and how a grouped table sums them up (v1 "Based on field", "Summarization"). */
export function BaseFieldForm({ config, base, onChange }: BaseFieldFormProps) {
  const fields = base.fieldsOf(asString(config['formatType']));
  const summarization = summarizationSetting(config, base);
  const pick = (key: string) => onChange(withBaseField(config, fields.find(choice => choice.value === key)?.field, base.grouped));
  return (
    <div className="settings-row">
      <SelectSetting className="flex-1" label="Based on field" options={fields} value={fieldKeyOf(config['baseOnField'])} onChange={pick} />
      {summarization && (
        <SelectSetting className="flex-1" label="Summarization" options={summarization.options} value={summarization.value} onChange={value => onChange(withValue(config, 'summarization', value))} />
      )}
    </div>
  );
}
