import { Alert, Button, Modal } from 'antd';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { ErrorState } from '@/shared/status/ErrorState';
import { Loading } from '@/shared/status/Loading';
import { DependentsView } from './DependentsView';
import type { MetricDependents } from './metricDetail.types';

interface DeleteMetricDialogViewProps {
  name: string;
  dependents: MetricDependents;
  removal: {
    isDeleting: boolean;
    /** Why the last try failed. */
    error: Error | null;
    /** `force` deletes it although something uses it. */
    onDelete: (force: boolean) => void;
  };
  onClose: () => void;
}

/** Confirms deleting a metric, with what would break. There is no delete button until that is known. */
export function DeleteMetricDialogView({ name, dependents, removal, onClose }: DeleteMetricDialogViewProps) {
  const { usages, ratios, error, isFetching, onReload } = dependents;
  const known = !isFetching && !error && usages && ratios ? { usages, ratios } : undefined;
  const isUsed = known !== undefined && (known.usages.length > 0 || known.ratios.length > 0);

  return (
    <Modal
      open
      centered
      title="Delete metric"
      closable={false}
      keyboard={!removal.isDeleting}
      mask={{ closable: false }}
      onCancel={onClose}
      footer={
        <>
          <Button disabled={removal.isDeleting} onClick={onClose}>
            Cancel
          </Button>
          {known && (
            <Button type="primary" danger loading={removal.isDeleting} onClick={() => removal.onDelete(isUsed)}>
              {isUsed ? 'Delete anyway' : 'Delete'}
            </Button>
          )}
        </>
      }
    >
      {removal.error && <Alert className="mb-3" type="error" showIcon title={toErrorMessage(removal.error)} />}
      {isFetching && <Loading />}
      {!isFetching && Boolean(error) && <ErrorState message={toErrorMessage(error)} onRetry={onReload} />}
      {known && !isUsed && <p>Permanently delete metric "{name}"? No widget or ratio uses it.</p>}
      {known && isUsed && (
        <>
          <p>These use metric "{name}" and will stop working when it is deleted:</p>
          <div className="max-h-80 overflow-auto">
            <DependentsView usages={known.usages} ratios={known.ratios} />
          </div>
        </>
      )}
    </Modal>
  );
}
