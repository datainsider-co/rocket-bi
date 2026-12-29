import { useState } from 'react';
import { Input } from 'antd';
import { KPI_ICON_GROUPS, searchIcons } from './numberTabs.utils';

interface IconGridViewProps {
  value: string;
  color: string;
  background: string;
  disabled: boolean;
  /** The icons picked last, in a group of their own once there are any. */
  recent: readonly string[];
  onChange: (iconClass: string) => void;
}

/** v1 `IconPicker`: the recent icons, then the chart setting icons by group, filtered by name. */
export function IconGridView({ value, color, background, disabled, recent, onChange }: IconGridViewProps) {
  const [keyword, setKeyword] = useState('');
  const allGroups = recent.length > 0 ? [{ group: 'Recent', icons: recent }, ...KPI_ICON_GROUPS] : KPI_ICON_GROUPS;
  const groups = searchIcons(allGroups, keyword);
  return (
    <div className="flex flex-col gap-2">
      <Input.Search placeholder="Filter..." allowClear disabled={disabled} value={keyword} onChange={event => setKeyword(event.target.value)} />
      <div className="max-h-56 overflow-auto rounded border border-solid border-black/10 p-2">
        {groups.map(({ group, icons }) => (
          <fieldset key={group} aria-label={group} className="m-0 mb-2 min-w-0 border-0 p-0">
            <div className="mb-1 text-xs text-black/45">{group}</div>
            <div className="grid grid-cols-8 gap-1">
              {icons.map(icon => (
                <button
                  key={icon}
                  type="button"
                  title={icon}
                  aria-label={icon}
                  aria-pressed={icon === value}
                  disabled={disabled}
                  onClick={() => onChange(icon)}
                  className={`flex h-8 cursor-pointer items-center justify-center rounded border border-solid text-lg disabled:cursor-not-allowed disabled:opacity-50 ${icon === value ? 'border-[var(--color-brand)]' : 'border-transparent'}`}
                  style={{ color, background }}
                >
                  <i className={icon} aria-hidden />
                </button>
              ))}
            </div>
          </fieldset>
        ))}
        {groups.length === 0 && <div className="text-center text-xs text-black/45">No icons match.</div>}
      </div>
    </div>
  );
}
