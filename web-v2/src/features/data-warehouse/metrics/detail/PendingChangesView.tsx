import { Button, Typography } from 'antd';
import type { MetricVersion } from '@/core/semantic/Metric';
import { formatDateTime } from '@/shared/listing/listing.utils';
import { DefinitionRowView } from './DefinitionRowView';
import type { DefinitionState, MetricDetailActions, MetricNames } from './metricDetail.types';

interface PendingChangesViewProps {
  running: DefinitionState;
  pending: DefinitionState;
  /** Who proposed the pending definition and when. */
  version?: MetricVersion;
  metricNames: MetricNames;
  format?: string;
  actions: MetricDetailActions;
}

/** For admins: the definition that runs and the one waiting for approval, each with what it is worth. */
export function PendingChangesView({ running, pending, version, metricNames, format, actions }: PendingChangesViewProps) {
  return (
    <section aria-label="Pending changes" className="rounded-lg border border-solid border-[var(--ant-color-warning-border)] bg-[var(--ant-color-warning-bg)] p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <Typography.Text strong>Changes waiting for approval</Typography.Text>
          {version && (
            <div>
              <Typography.Text type="secondary">
                Proposed by {version.createdBy}, {formatDateTime(version.createdAt)}
              </Typography.Text>
            </div>
          )}
        </div>
        <Button type="primary" loading={actions.isCertifying} disabled={actions.isDiscarding} onClick={actions.onCertify}>
          Certify
        </Button>
        <Button loading={actions.isDiscarding} disabled={actions.isCertifying} onClick={actions.onDiscardPending}>
          Discard pending
        </Button>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-4 gap-y-2">
        <DefinitionRowView label="Running" state={running} metricNames={metricNames} format={format} />
        <DefinitionRowView label="Pending" state={pending} metricNames={metricNames} format={format} />
      </div>
    </section>
  );
}
