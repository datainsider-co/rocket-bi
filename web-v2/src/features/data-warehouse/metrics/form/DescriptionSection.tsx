import { Input, Select } from 'antd';
import type { Control } from 'react-hook-form';
import { FormField } from '@/shared/form/FormField';
import { CheckedField } from './CheckedField';
import { FormSection } from './FormSection';
import type { MetricFormValues } from './metricForm.utils';

/** What the metric is and what else people call it. */
export function DescriptionSection({ control }: { control: Control<MetricFormValues> }) {
  return (
    <FormSection title="What it is">
      <FormField
        control={control}
        name="description"
        label="Description"
        render={field => <Input.TextArea {...field} autoSize={{ minRows: 2, maxRows: 8 }} placeholder="What it measures, and what it leaves out" />}
      />
      <CheckedField
        control={control}
        name="synonyms"
        label="Other names"
        notes={{ hint: 'What people also call it, so that search and the chatbot find it. Press Enter after each.' }}
        render={field => <Select {...field} mode="tags" open={false} suffixIcon={null} tokenSeparators={[',']} placeholder="sales, turnover" />}
      />
    </FormSection>
  );
}
