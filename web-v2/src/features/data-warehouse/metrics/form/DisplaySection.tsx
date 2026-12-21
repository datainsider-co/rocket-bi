import { Input, Radio } from 'antd';
import type { Control } from 'react-hook-form';
import { FormField } from '@/shared/form/FormField';
import { CheckedField } from './CheckedField';
import { FormSection } from './FormSection';
import type { MetricFormValues } from './metricForm.utils';

const FORMATS = [
  { value: 'number', label: 'Number' },
  { value: 'currency', label: 'Currency' },
  { value: 'percent', label: 'Percent' }
];
const DIRECTIONS = [
  { value: 'up_is_good', label: 'Up is good' },
  { value: 'down_is_good', label: 'Down is good' },
  { value: 'neutral', label: 'Neutral' }
];

interface DisplaySectionProps {
  control: Control<MetricFormValues>;
  format: MetricFormValues['format'];
}

/** How the value is written and which way it should go. */
export function DisplaySection({ control, format }: DisplaySectionProps) {
  return (
    <FormSection title="Format and direction">
      <div className="flex flex-wrap gap-x-4">
        <CheckedField
          control={control}
          name="format"
          label="Format"
          notes={{ hint: format === 'percent' && 'The value is a share of 1: 0.25 shows as 25%.' }}
          render={({ value, onChange }) => <Radio.Group aria-label="Format" optionType="button" options={FORMATS} value={value} onChange={onChange} />}
        />
        {format === 'currency' && (
          <FormField
            control={control}
            name="currencyCode"
            label="Currency code"
            required
            render={field => (
              <Input {...field} className="w-28" maxLength={3} placeholder="USD" onChange={event => field.onChange(event.target.value.toUpperCase())} />
            )}
          />
        )}
      </div>
      <FormField
        control={control}
        name="direction"
        label="Direction"
        render={({ value, onChange }) => <Radio.Group aria-label="Direction" optionType="button" options={DIRECTIONS} value={value} onChange={onChange} />}
      />
    </FormSection>
  );
}
