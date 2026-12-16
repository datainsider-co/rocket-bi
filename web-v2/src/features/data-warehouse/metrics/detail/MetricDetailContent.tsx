import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Metric, MetricDetail } from '@/core/semantic/Metric';
import { metricEditPath, METRICS_PATH } from '../../warehouse.utils';
import { DeleteMetricDialog } from './DeleteMetricDialog';
import { MetricDetailView } from './MetricDetailView';
import { useCertifyActions } from './useCertifyActions';
import { useMetricDetail } from './useMetricDetail';

interface MetricDetailContentProps {
  detail: MetricDetail;
  metricsById: ReadonlyMap<number, Metric>;
}

/** A loaded metric, what its admins can do with it, and the delete dialog. */
export function MetricDetailContent({ detail, metricsById }: MetricDetailContentProps) {
  const { metric } = detail;
  const navigate = useNavigate();
  const state = useMetricDetail(detail, metricsById);
  const certifyActions = useCertifyActions(metric);
  const [isDeleteOpen, setDeleteOpen] = useState(false);

  const handleDeleted = () => {
    setDeleteOpen(false);
    // Back must not lead to a metric that is gone.
    void navigate(METRICS_PATH, { replace: true });
  };

  return (
    <>
      <MetricDetailView
        state={state}
        actions={{ ...certifyActions, onEdit: () => void navigate(metricEditPath(metric.id)), onDelete: () => setDeleteOpen(true) }}
      />
      {isDeleteOpen && <DeleteMetricDialog metric={metric} onClose={() => setDeleteOpen(false)} onDeleted={handleDeleted} />}
    </>
  );
}
