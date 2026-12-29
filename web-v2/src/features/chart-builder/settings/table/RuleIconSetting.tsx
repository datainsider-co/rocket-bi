import { useRef, useState } from 'react';
import { Button, Popover } from 'antd';
import { SettingField } from '@/shared/settings/fields/SettingField';
import { RuleIconGridView } from './RuleIconGridView';

interface RuleIconSettingProps {
  label: string;
  value: string;
  className?: string;
  onChange: (icon: string) => void;
}

/** A rule's icon, picked in a grid under it (v1 `IconPicker`). The focus goes to the chosen icon and back. */
export function RuleIconSetting({ label, value, className, onChange }: RuleIconSettingProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const change = (next: boolean) => {
    setOpen(next);
    if (!next && grid.current?.contains(document.activeElement)) trigger.current?.focus();
  };
  const focusChosen = () => (grid.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? grid.current?.querySelector('button'))?.focus();
  const pick = (icon: string) => {
    onChange(icon);
    change(false);
  };
  return (
    <SettingField label={label} className={className}>
      <Popover
        trigger="click"
        placement="bottomLeft"
        open={open}
        onOpenChange={change}
        afterOpenChange={shown => shown && focusChosen()}
        destroyOnHidden
        content={<RuleIconGridView ref={grid} value={value} onPick={pick} />}
      >
        <Button ref={trigger} className="text-lg" aria-haspopup="dialog" aria-expanded={open}>
          {value}
        </Button>
      </Popover>
    </SettingField>
  );
}
