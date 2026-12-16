import { Alert, Radio } from 'antd';
import { FormField } from '@/shared/form/FormField';
import { FormSection } from './FormSection';
import { RatioDefinitionFields } from './RatioDefinitionFields';
import { SimpleDefinitionFields } from './SimpleDefinitionFields';
import type { MetricFormModel } from './useMetricForm';

const TYPES = [
  { value: 'simple', label: 'Simple' },
  { value: 'ratio', label: 'Ratio' }
];

type DefinitionSectionProps = Pick<MetricFormModel, 'fields' | 'check' | 'baseTable' | 'components' | 'canEditDefinition' | 'createsPending' | 'original'>;

/** How the metric is computed: a formula over one table, or one metric divided by another. */
export function DefinitionSection(props: DefinitionSectionProps) {
  const { fields, check, baseTable, components, canEditDefinition, createsPending, original } = props;
  if (!canEditDefinition) {
    return (
      <FormSection title="Definition">
        <Alert
          type="warning"
          showIcon
          className="mb-4"
          title="This metric's definition can't be edited here"
          description="It uses something this page does not know. Saving keeps it as it is; the other fields can be edited."
        />
      </FormSection>
    );
  }
  return (
    <FormSection title="Definition">
      <FormField
        control={fields.control}
        name="type"
        label="Type"
        render={({ value, onChange }) => <Radio.Group aria-label="Type" optionType="button" options={TYPES} value={value} onChange={onChange} />}
      />
      {fields.values.type === 'ratio' ? (
        <RatioDefinitionFields fields={fields} components={components} selfId={original?.metric.id} />
      ) : (
        <SimpleDefinitionFields fields={fields} check={check} baseTable={baseTable} />
      )}
      {/* Last, so that its coming does not move the field being edited. */}
      {createsPending && (
        <Alert
          type="info"
          showIcon
          className="mb-4"
          title="Saving creates a pending version. Widgets keep using the running version until it is certified."
        />
      )}
    </FormSection>
  );
}
