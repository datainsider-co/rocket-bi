import { useState } from 'react';
import { Modal } from 'antd';
import { asArray, asRecord, type JsonObject } from '@/core/json/json';
import { ColorFormatForm } from './ColorFormatForm';
import { DataBarForm } from './DataBarForm';
import { invalidBounds, invalidRules, isUsableBase, savedFormatting, type FormattingBase, type FormattingType } from './formattingTabs.utils';
import { IconFormatForm } from './IconFormatForm';

interface ConditionalFormattingModalProps {
  type: FormattingType;
  title: string;
  initial: JsonObject;
  base: FormattingBase;
  onSave: (config: JsonObject) => void;
  onCancel: () => void;
}

function isValid(type: FormattingType, config: JsonObject, grouped: boolean): boolean {
  if (type === 'dataBar') return invalidBounds(config, ['min', 'max']).length === 0;
  if (!isUsableBase(config, grouped)) return false;
  if (config['formatType'] === 'fieldValue') return true;
  if (type === 'icon') return invalidRules(asArray(asRecord(config['rules'])['iconRules'])).length === 0;
  if (config['formatType'] === 'rules') return invalidRules(asArray(asRecord(config['rules'])['colorRules'])).length === 0;
  return invalidBounds(asRecord(config['scale']), ['min', 'center', 'max']).length === 0;
}

/** v1 `ConditionalFormattingModal`: a formatting's draft, saved whole on OK when its field and numbers are valid. */
export function ConditionalFormattingModal({ type, title, initial, base, onSave, onCancel }: ConditionalFormattingModalProps) {
  const [draft, setDraft] = useState(initial);
  const valid = isValid(type, draft, base.grouped);
  const save = () => onSave(type === 'dataBar' ? draft : savedFormatting(draft, base));
  return (
    <Modal open title={title} width={type === 'dataBar' ? 420 : 720} okText="Save" okButtonProps={{ disabled: !valid }} maskClosable={false} onOk={save} onCancel={onCancel}>
      {type === 'dataBar' && <DataBarForm config={draft} onChange={setDraft} />}
      {type === 'icon' && <IconFormatForm config={draft} base={base} onChange={setDraft} />}
      {(type === 'backgroundColor' || type === 'color') && <ColorFormatForm config={draft} base={base} onChange={setDraft} />}
    </Modal>
  );
}
