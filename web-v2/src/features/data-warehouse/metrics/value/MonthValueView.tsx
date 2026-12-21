import { Spin, Tooltip, Typography } from 'antd';
import { formatMetricValue } from '../metrics.utils';
import type { MonthValue } from './monthValue.utils';

interface MonthValueViewProps {
  month: MonthValue;
  /** `number`, `percent` or `currency:<ISO code>`. */
  format?: string;
}

/** `$1,200.00 Nov 2026`; without a value, `—` that tells why on hover. */
export function MonthValueView({ month, format }: MonthValueViewProps) {
  if (month.isLoading) return <Spin size="small" aria-label="Loading value" />;
  if (month.value === undefined) {
    return (
      <Tooltip title={month.reason}>
        <span role="note" aria-label={`No value: ${month.reason ?? 'unknown reason'}`}>
          —
        </span>
      </Tooltip>
    );
  }
  return (
    <span className="whitespace-nowrap">
      {formatMetricValue(month.value, format)} <Typography.Text type="secondary">{month.label}</Typography.Text>
    </span>
  );
}
