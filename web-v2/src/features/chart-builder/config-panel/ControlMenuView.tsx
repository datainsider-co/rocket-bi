import type { ReactElement } from 'react';
import { Dropdown } from 'antd';
import type { ChartControl } from '@/core/chart-builder/chartControls';
import { droppedControl } from '../dnd/builderDnd.utils';
import type { DroppedField } from '../state/builderState.utils';
import { controlMenuItems, controlOfKey } from './fieldMenu.utils';

interface ControlMenuViewProps {
  controls: readonly ChartControl[];
  onPick: (field: DroppedField) => void;
  /** What opens the menu on click. */
  children: ReactElement;
}

/** Picks a chart control from a menu (v1 `SelectFieldContext.showSuggestChartControls`), instead of dragging it. */
export function ControlMenuView({ controls, onPick, children }: ControlMenuViewProps) {
  return (
    <Dropdown
      trigger={['click']}
      classNames={{ root: 'builder-field-menu' }}
      menu={{
        items: controlMenuItems(controls),
        onClick: ({ key }) => {
          const control = controlOfKey(controls, key);
          if (control) onPick(droppedControl(control));
        }
      }}
    >
      {children}
    </Dropdown>
  );
}
