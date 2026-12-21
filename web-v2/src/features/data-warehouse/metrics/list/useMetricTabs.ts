import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import type { MetricStatus } from '@/core/semantic/Metric';
import { SemanticService } from '@/core/semantic/SemanticService';
import { metricListQueryOptions } from '../metricsQueries';
import { defaultTab, type MetricCounts } from './metricsList.utils';

export interface MetricTabs {
  /** `undefined` until the drafts are counted, which decides where the page opens. */
  readonly active: MetricStatus | undefined;
  readonly counts: MetricCounts;
  readonly onChange: (tab: MetricStatus) => void;
}

/** How many metrics have `status`, whatever is searched for. */
function useMetricCount(status: MetricStatus) {
  const service = useDi(SemanticService);
  const { data, isPending } = useQuery(metricListQueryOptions(service, { status, from: 0, size: 1 }));
  return { total: data?.total, isPending };
}

/**
 * The status tabs. The default one is chosen once, when the drafts are counted (or can't be), so that certifying the
 * last draft or scanning new ones doesn't move the user to another tab.
 */
export function useMetricTabs(): MetricTabs {
  const draft = useMetricCount('draft');
  const certified = useMetricCount('certified');
  const broken = useMetricCount('broken');
  const [active, setActive] = useState<MetricStatus>();
  if (active === undefined && !draft.isPending) setActive(defaultTab(draft.total));

  return { active, counts: { draft: draft.total, certified: certified.total, broken: broken.total }, onChange: setActive };
}
