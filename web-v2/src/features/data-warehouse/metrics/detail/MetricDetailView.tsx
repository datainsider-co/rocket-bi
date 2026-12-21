import { Alert, Tabs } from 'antd';
import { DefinitionView } from './DefinitionView';
import { LinkedWidgetsView } from './LinkedWidgetsView';
import type { MetricDetailActions, MetricDetailState } from './metricDetail.types';
import { pendingVersionOf, versionRowsOf } from './metricDetail.utils';
import { MetricHeaderView } from './MetricHeaderView';
import { MetricInfoView } from './MetricInfoView';
import { PendingChangesView } from './PendingChangesView';
import { TargetsView } from './TargetsView';
import { VersionHistoryView } from './VersionHistoryView';

interface MetricDetailViewProps {
  state: MetricDetailState;
  actions: MetricDetailActions;
}

/** A metric from top to bottom: what it is, what waits for approval, then a tab for each thing to look into. */
export function MetricDetailView({ state, actions }: MetricDetailViewProps) {
  const { detail, metricNames, isAdmin, running, pending, dependents } = state;
  const { metric } = detail;
  const usageCount = dependents.usages ? ` (${dependents.usages.length})` : '';

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">
      <MetricHeaderView metric={metric} isAdmin={isAdmin} actions={actions} />
      <div className="flex flex-col gap-4">
        {metric.status === 'broken' && (
          <Alert type="error" showIcon title="This metric is broken" description={metric.brokenReason} />
        )}
        {pending && (
          <PendingChangesView
            running={running}
            pending={pending}
            version={pendingVersionOf(detail)}
            metricNames={metricNames}
            format={metric.format}
            actions={actions}
          />
        )}
        <MetricInfoView metric={metric} value={running.value} />
        <Tabs
          items={[
            {
              key: 'definition',
              label: 'Definition',
              children: <DefinitionView definition={running.definition} table={running.table} metricNames={metricNames} />
            },
            { key: 'targets', label: 'Targets', children: <TargetsView targets={metric.targets} format={metric.format} /> },
            { key: 'usage', label: `Linked widgets${usageCount}`, children: <LinkedWidgetsView dependents={dependents} /> },
            {
              key: 'versions',
              label: 'Version history',
              children: <VersionHistoryView rows={versionRowsOf(detail, isAdmin)} metricNames={metricNames} />
            }
          ]}
        />
      </div>
    </div>
  );
}
