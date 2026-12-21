import { Alert, Typography } from 'antd';
import { Loading } from '@/shared/status/Loading';
import type { MetricPreviewState } from './metricPreview.utils';
import { PreviewValuesView } from './PreviewValuesView';

interface MetricPreviewViewProps {
  state: MetricPreviewState;
  format?: string;
}

/** What a definition gives, or why there is nothing to see yet. */
export function MetricPreviewView({ state, format }: MetricPreviewViewProps) {
  switch (state.kind) {
    case 'incomplete':
      return <Typography.Text type="secondary">Complete the definition to see a preview</Typography.Text>;
    case 'loading':
      return (
        <div className="h-40">
          <Loading />
        </div>
      );
    case 'failed':
      return <Alert type="error" showIcon title={state.message} />;
    case 'values':
      return <PreviewValuesView values={state} format={format} isUpdating={state.isUpdating} />;
  }
}
