import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { MetricDetail } from '@/core/semantic/Metric';
import { useUnsavedGuard } from '@/shared/routing/useUnsavedGuard';
import { useToast } from '@/shared/toast/useToast';
import { metricPath, METRICS_PATH } from '../../warehouse.utils';
import type { MeasureCheck } from './formula.utils';
import { editedDefinitionOf, formatOf } from './metricForm.utils';
import { definitionChanged, isSaveLocked, previewInputOf, saveErrorField, saveOf } from './metricFormSave.utils';
import { useBaseTable, type BaseTable } from './useBaseTable';
import { useMeasureCheck } from './useMeasureCheck';
import { useMetricFields, type MetricFields } from './useMetricFields';
import { useRatioComponents, type RatioComponents } from './useRatioComponents';
import { useSaveMetric } from './useSaveMetric';

export interface MetricFormModel {
  /** The metric edited; none for a new one. */
  readonly original?: MetricDetail;
  readonly fields: MetricFields;
  readonly check: MeasureCheck;
  readonly baseTable: BaseTable;
  readonly components: RatioComponents;
  /** False when the metric's definition can't be read: the form leaves it alone. */
  readonly canEditDefinition: boolean;
  /** Saving proposes a new version of a certified metric. */
  readonly createsPending: boolean;
  /** The props of `MetricPreviewPanel`. */
  readonly preview: ReturnType<typeof previewInputOf> & { format: string; runningMetricId?: number };
  readonly saving: boolean;
  readonly canSave: boolean;
  /** Why the save failed, when no field is to blame. */
  readonly refusal?: string;
  readonly onSave: () => void;
  readonly onCancel: () => void;
}

/**
 * The metric form: a new metric, or `detail` as it was when the form opened (a later refetch must not change what the
 * edit is compared with).
 */
export function useMetricForm(detail?: MetricDetail): MetricFormModel {
  const [original] = useState(detail);
  const fields = useMetricFields(original);
  const { values } = fields;
  const check = useMeasureCheck(values);
  const baseTable = useBaseTable(values.dbName, values.tblName);
  const components = useRatioComponents(values.type === 'ratio');
  const navigate = useNavigate();
  const toast = useToast();
  const release = useUnsavedGuard(fields.unsaved);
  const [refusal, setRefusal] = useState<string>();

  const { save, saving } = useSaveMetric({
    onSaved: id => {
      toast.success(`${values.displayName.trim()} has been saved`);
      release();
      void navigate(metricPath(id));
    },
    onRefused: message => {
      const field = saveErrorField(message, values.type, !original);
      if (field) fields.onRefusedField(field, message);
      else setRefusal(message);
    }
  });

  const onSave = () => {
    setRefusal(undefined);
    fields.submit(valid => {
      const request = saveOf(valid, check.measure, original);
      if (request) save(request);
    });
  };

  const isCertified = original?.metric.publishedVersionId !== undefined;
  return {
    original,
    fields,
    check,
    baseTable,
    components,
    canEditDefinition: !original || editedDefinitionOf(original) !== undefined,
    createsPending: isCertified && definitionChanged(values, check.measure, original),
    preview: { ...previewInputOf(values, check), format: formatOf(values), runningMetricId: isCertified ? original.metric.id : undefined },
    saving,
    canSave: !isSaveLocked(values, check, original) && (!original || fields.unsaved),
    refusal,
    onSave,
    onCancel: () => void navigate(original ? metricPath(original.metric.id) : METRICS_PATH)
  };
}
