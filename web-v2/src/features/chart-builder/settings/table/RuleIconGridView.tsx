import type { Ref } from 'react';
import { isSameIcon, RULE_ICONS } from './ruleIcons.utils';

interface RuleIconGridViewProps {
  value: string;
  ref?: Ref<HTMLDivElement>;
  onPick: (icon: string) => void;
}

/** v1 `IconPicker`'s list: every icon a rule can show, the chosen one marked. An icon's text is its name. */
export function RuleIconGridView({ value, ref, onPick }: RuleIconGridViewProps) {
  return (
    <div ref={ref} className="max-h-52 overflow-auto">
      <fieldset aria-label="Icons" className="m-0 grid min-w-0 grid-cols-8 gap-1 border-0 p-1">
        {RULE_ICONS.map(icon => {
          const chosen = isSameIcon(icon, value);
          return (
            <button
              key={icon}
              type="button"
              aria-pressed={chosen}
              onClick={() => onPick(icon)}
              className={`flex size-8 cursor-pointer items-center justify-center rounded border border-solid bg-transparent p-0 text-xl hover:bg-black/5 ${chosen ? 'border-[var(--color-brand)]' : 'border-transparent'}`}
            >
              {icon}
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}
