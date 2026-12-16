import { Typography } from 'antd';
import type { MetricDefinition } from '@/core/semantic/MetricDefinition';

interface MetricPreviewPanelProps {
  /** What the form describes so far; none until it is complete. */
  definition?: MetricDefinition;
  /** `number`, `percent` or `currency:<ISO code>`. */
  format?: string;
  /** The certified metric being edited, to compare with. */
  runningMetricId?: number;
}

/** What the definition being typed would give. */
export function MetricPreviewPanel(_props: MetricPreviewPanelProps) {
  return <Typography.Text type="secondary">Complete the formula to see a preview</Typography.Text>;
}
