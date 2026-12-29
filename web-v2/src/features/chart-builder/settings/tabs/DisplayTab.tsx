import { useState } from 'react';
import { boolAt, numberAt, textAt } from '../vizValue.utils';
import { DASH_STYLES, LINE_WIDTHS, type SettingOption } from '../settingOptions';
import { RevertButton } from '@/shared/settings/fields/RevertButton';
import { SelectSetting } from '@/shared/settings/fields/SelectSetting';
import { TextSetting } from '@/shared/settings/fields/TextSetting';
import { ToggleSetting } from '@/shared/settings/fields/ToggleSetting';
import { displayRevert, hasDash, hasMarker, seriesPath, seriesTypeChange, seriesTypeChoices, seriesTypeOf } from './seriesTabs.utils';
import type { TabProps } from './tabProps';

interface DisplayTabProps extends TabProps {
  chartType: string;
  /** The response's series (`seriesChoicesOf`). */
  series: readonly SettingOption[];
}

/** v1 `DisplayTab`: one series at a time, its name, type, marker, dash, line width and axis. */
export function DisplayTab({ viz, onChange, chartType, series }: DisplayTabProps) {
  const [picked, setPicked] = useState<string>();
  const current = series.find(choice => choice.value === picked) ?? series[0];
  if (!current) return <p className="m-0 text-sm text-black/45">The series show once the chart has data.</p>;

  const key = current.value;
  const type = seriesTypeOf(viz, key);
  const set = (path: string) => (value: unknown) => onChange({ [seriesPath(key, path)]: value });
  const dualAxis = boolAt(viz, 'yAxis[1].visible', false) && series.length > 1;
  return (
    <div className="settings-stack">
      <SelectSetting label="Series" options={series} value={key} onChange={setPicked} />
      <TextSetting label="Display name" value={textAt(viz, seriesPath(key, 'name'), current.label)} onChange={set('name')} />
      <SelectSetting label="Type" options={seriesTypeChoices(chartType)} value={type} onChange={next => onChange(seriesTypeChange(key, next))} />
      {hasMarker(type) && <ToggleSetting label="Show marker" value={boolAt(viz, seriesPath(key, 'marker.enabled'), false)} onChange={set('marker.enabled')} />}
      {hasDash(type) && (
        <div className="settings-row">
          <SelectSetting className="flex-1" label="Dash style" options={DASH_STYLES} value={textAt(viz, seriesPath(key, 'dashStyle'), 'Solid')} onChange={set('dashStyle')} />
          <SelectSetting className="w-24" label="Line width" options={LINE_WIDTHS} value={numberAt(viz, seriesPath(key, 'lineWidth'), 2)} onChange={set('lineWidth')} />
        </div>
      )}
      {dualAxis && (
        <ToggleSetting label="Use second axis" value={numberAt(viz, seriesPath(key, 'yAxis'), 0) !== 0} onChange={enabled => onChange({ [seriesPath(key, 'yAxis')]: enabled ? 1 : 0 })} />
      )}
      <RevertButton onRevert={() => onChange(displayRevert(key, current.label))} />
    </div>
  );
}
