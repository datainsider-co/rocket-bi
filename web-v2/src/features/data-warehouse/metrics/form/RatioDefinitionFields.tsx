import { Alert, Select } from 'antd';
import { CheckedField } from './CheckedField';
import { componentOptions, componentProblem, ratioWarningTexts } from './ratioComponents.utils';
import { RetryMessage } from './RetryMessage';
import type { MetricFields } from './useMetricFields';
import type { RatioComponents } from './useRatioComponents';

interface RatioDefinitionFieldsProps {
  fields: MetricFields;
  components: RatioComponents;
  /** The metric being edited, which can't be a part of itself. */
  selfId?: number;
}

const PARTS = [
  { name: 'numeratorId', label: 'Numerator' },
  { name: 'denominatorId', label: 'Denominator' }
] as const;
const SEARCH = { optionFilterProp: 'label' };

/** The two simple metrics a ratio divides, and what to know about the pair. */
export function RatioDefinitionFields({ fields, components, selfId }: RatioDefinitionFieldsProps) {
  const { numeratorId, denominatorId } = fields.values;
  const { metrics, loading, error, retry } = components;
  const warnings = ratioWarningTexts(metrics, numeratorId, denominatorId);
  return (
    <>
      <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
        {PARTS.map(({ name, label }) => (
          <CheckedField
            key={name}
            control={fields.control}
            name={name}
            label={label}
            required
            notes={{ problem: error ? <RetryMessage message={error} onRetry={retry} /> : componentProblem(metrics, fields.values[name]) }}
            render={({ value, ...field }) => (
              <Select
                {...field}
                showSearch={SEARCH}
                placeholder="Select a metric"
                loading={loading}
                options={componentOptions(metrics, { selfId, pickedId: value })}
                value={value ?? undefined}
              />
            )}
          />
        ))}
      </div>
      {warnings.map(warning => (
        <Alert key={warning} type="warning" showIcon className="mb-4" title={warning} />
      ))}
    </>
  );
}
