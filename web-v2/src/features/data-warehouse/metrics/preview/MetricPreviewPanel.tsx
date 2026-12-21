import type { MetricDefinition } from '@/core/semantic/MetricDefinition';
import { MetricPreviewView } from './MetricPreviewView';
import { useMetricPreview } from './useMetricPreview';

interface MetricPreviewPanelProps {
  /** What the form describes so far; none until it is complete. */
  definition?: MetricDefinition;
  /** There is no `definition` only because the formula is being checked: the numbers before stay, marked as updating. */
  isChecking?: boolean;
  /** `number`, `percent` or `currency:<ISO code>`. */
  format?: string;
  /** The certified metric being edited, to compare with. */
  runningMetricId?: number;
}

/** What the definition being typed would give. */
export function MetricPreviewPanel({ definition, isChecking, format, runningMetricId }: MetricPreviewPanelProps) {
  const state = useMetricPreview(definition, { runningMetricId, isChecking });
  return <MetricPreviewView state={state} format={format} />;
}
