import { useState } from 'react';
import { Calendar, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { EtlJob } from '@/core/data-cook/EtlJob';
import { HeaderDialog } from '@/shared/dialogs/HeaderDialog';
import { isPastDay } from './etlListing.utils';

interface ForceRunModalProps {
  etl: EtlJob;
  /** When the dialog opened: today is picked, earlier days are disabled. */
  now: number;
  isSubmitting: boolean;
  onSubmit: (day: Dayjs) => void;
  onClose: () => void;
}

/**
 * v1 `ForceRunSettingModal`: pick the day the ETL runs, today by default. Today runs it now, a later day at its
 * start; the schedule goes on afterwards.
 */
export function ForceRunModal({ etl, now, isSubmitting, onSubmit, onClose }: ForceRunModalProps) {
  const [day, setDay] = useState(() => dayjs(now));

  return (
    <HeaderDialog title="Force Run" actionName="Force Run" width={420} grey saving={isSubmitting} cancelWhileSaving onSubmit={() => onSubmit(day)} onCancel={onClose}>
      <div className="header-dialog__panel">
        <Typography.Paragraph type="secondary">
          Select the day to run <Typography.Text strong>{etl.displayName}</Typography.Text>
        </Typography.Paragraph>
        <Calendar
          fullscreen={false}
          value={day}
          disabledDate={date => isPastDay(date, now)}
          onSelect={date => setDay(date)}
        />
      </div>
    </HeaderDialog>
  );
}
