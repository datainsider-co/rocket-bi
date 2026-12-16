import { Input } from 'antd';
import { FormField } from '@/shared/form/FormField';
import { CheckedField } from './CheckedField';
import { FormSection } from './FormSection';
import type { MetricFields } from './useMetricFields';

interface BasicsSectionProps {
  fields: MetricFields;
  isEditing: boolean;
}

/** The display name, and the code it suggests until one is typed. */
export function BasicsSection({ fields, isEditing }: BasicsSectionProps) {
  const { control, onDisplayName, onCode } = fields;
  const hint = isEditing ? 'The code never changes.' : "What other tools call it by. It can't be changed later.";
  return (
    <FormSection title="Name">
      <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
        <FormField
          control={control}
          name="displayName"
          label="Display name"
          required
          render={field => <Input {...field} placeholder="Net revenue" onChange={event => onDisplayName(event.target.value)} />}
        />
        <CheckedField
          control={control}
          name="name"
          label="Code"
          required={!isEditing}
          notes={{ hint }}
          render={field => (
            <Input
              {...field}
              readOnly={isEditing}
              variant={isEditing ? 'filled' : 'outlined'}
              placeholder="net_revenue"
              onChange={event => onCode(event.target.value)}
            />
          )}
        />
      </div>
    </FormSection>
  );
}
