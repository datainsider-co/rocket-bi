import { useState } from 'react';
import { InputNumber } from 'antd';
import { SettingField } from './SettingField';

interface NumberSettingProps {
  label: string;
  value: number;
  min?: number;
  step?: number;
  disabled?: boolean;
  className?: string;
  onChange: (value: number) => void;
}

/** A number applied on Enter or when the field loses focus; anything else is dropped. */
export function NumberSetting({ label, value, min, step, disabled, className, onChange }: NumberSettingProps) {
  // Remounts the input after each commit: the owner may keep another number than the typed one.
  const [commits, setCommits] = useState(0);
  const commit = (text: string) => {
    const number = text.trim() === '' ? Number.NaN : Number(text);
    if (!Number.isFinite(number) || number === value) return;
    onChange(number);
    setCommits(commits + 1);
  };
  return (
    <SettingField label={label} className={className}>
      <InputNumber
        key={`${value}:${commits}`}
        className="w-full!"
        defaultValue={value}
        min={min}
        step={step}
        disabled={disabled}
        onBlur={event => commit(event.target.value)}
        // antd listens on the box around the input, so `currentTarget` is not the input.
        onPressEnter={event => commit((event.target as HTMLInputElement).value)}
      />
    </SettingField>
  );
}
