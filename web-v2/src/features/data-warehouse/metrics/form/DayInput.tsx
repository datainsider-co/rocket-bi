import { DatePicker } from 'antd';
import dayjs from 'dayjs';

const DAY_FORMAT = 'YYYY-MM-DD';

interface DayInputProps {
  label: string;
  /** `YYYY-MM-DD`, or `''` for no day. */
  value: string;
  onChange: (day: string) => void;
}

/** One day, as the text the server stores. A stored text that is not a day shows as none until one is picked. */
export function DayInput({ label, value, onChange }: DayInputProps) {
  const day = value ? dayjs(value) : null;
  return (
    <DatePicker
      aria-label={label}
      className="w-full"
      format={DAY_FORMAT}
      value={day?.isValid() ? day : null}
      onChange={next => onChange(next ? next.format(DAY_FORMAT) : '')}
    />
  );
}
