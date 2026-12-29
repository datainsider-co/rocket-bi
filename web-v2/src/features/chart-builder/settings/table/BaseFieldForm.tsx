import type { JsonObject } from '@/core/json/json';
import { fieldKeyOf } from '@/core/schema/fieldKeys';
import { SelectSetting } from '@/shared/settings/fields/SelectSetting';
import { baseFieldGroups, isUsableBase, offeredFields, summarizationSetting, withBaseField, withValue, type FormattingBase } from './formattingTabs.utils';

interface BaseFieldFormProps {
  config: JsonObject;
  base: FormattingBase;
  onChange: (config: JsonObject) => void;
}

/** The field whose values format the column, and how a grouped table sums them up (v1 "Based on field", "Summarization"). */
export function BaseFieldForm({ config, base, onChange }: BaseFieldFormProps) {
  const fields = offeredFields(config, base);
  const summarization = summarizationSetting(config, base);
  const pick = (key: string) => onChange(withBaseField(config, fields.find(choice => choice.value === key)?.field, base.grouped));
  return (
    <div className="flex flex-col gap-1">
      <div className="settings-row">
        <SelectSetting className="flex-1" label="Based on field" options={baseFieldGroups(fields)} searchable value={fieldKeyOf(config['baseOnField'])} onChange={pick} />
        {summarization && (
          <SelectSetting className="flex-1" label="Summarization" options={summarization.options} value={summarization.value} onChange={value => onChange(withValue(config, 'summarization', value))} />
        )}
      </div>
      {!isUsableBase(config, base) && (
        <p role="alert" className="m-0 text-xs text-[var(--ant-color-error,#ff4d4f)]">
          {fieldKeyOf(config['baseOnField']) === '' ? 'Pick a field.' : "The chart can't read this field. Pick another one."}
        </p>
      )}
    </div>
  );
}
