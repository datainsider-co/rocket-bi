import { Alert } from 'antd';
import type { Metric } from '@/core/semantic/Metric';

/** What to know about the metric edited before changing it; nothing for a new one. */
export function MetricFormNotices({ metric }: { metric?: Metric }) {
  return (
    <>
      {metric?.status === 'broken' && <Alert type="error" showIcon title="This metric is broken" description={metric.brokenReason} />}
      {metric?.pendingVersionId !== undefined && (
        <Alert type="info" showIcon title="You are editing the pending version" description="It waits for approval; widgets use the running version." />
      )}
    </>
  );
}
