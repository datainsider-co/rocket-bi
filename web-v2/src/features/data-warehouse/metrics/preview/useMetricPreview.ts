import { useMemo, useState } from 'react';
import type { MetricDefinition } from '@/core/semantic/MetricDefinition';
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue';
import { definitionKeyOf, definitionOfKey, previewStateOf, type MetricPreviewState } from './metricPreview.utils';
import { usePreviewResult } from './usePreviewResult';

/** How long a definition has to stay the same before it is computed. */
const PREVIEW_DEBOUNCE_MS = 500;

interface MetricPreviewOptions {
  readonly runningMetricId?: number;
  /** The definition is on its way: its formula is being checked. */
  readonly isChecking?: boolean;
  readonly now?: () => Date;
}

/**
 * The preview of the definition being typed. It follows what the definition means (its key), not the object, which the
 * form makes anew each render. The moment it changes, queries still running for the one before are cancelled.
 */
export function useMetricPreview(
  definition: MetricDefinition | undefined,
  { runningMetricId, isChecking = false, now = () => new Date() }: MetricPreviewOptions = {}
): MetricPreviewState {
  const [openedAt] = useState(now);
  const key = definitionKeyOf(definition);
  const isSettled = useDebouncedValue(key, PREVIEW_DEBOUNCE_MS) === key;
  const asked = useMemo(() => (isSettled ? definitionOfKey(key) : undefined), [isSettled, key]);
  const current = usePreviewResult(asked, { runningMetricId, now: openedAt, enabled: true });

  // The last definition that was answered: its numbers, read from the query cache, stay until the next answer.
  const [answeredKey, setAnsweredKey] = useState<string>();
  if (current && answeredKey !== key) setAnsweredKey(key);
  const answered = useMemo(() => definitionOfKey(answeredKey), [answeredKey]);
  const previous = usePreviewResult(answered, { runningMetricId, now: openedAt, enabled: false });

  return previewStateOf(definition !== undefined || isChecking, current, previous);
}
