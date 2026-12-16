import { Alert, Button, Form } from 'antd';
import { MetricPreviewPanel } from '../preview/MetricPreviewPanel';
import { BasicsSection } from './BasicsSection';
import { DefinitionSection } from './DefinitionSection';
import { DescriptionSection } from './DescriptionSection';
import { DisplaySection } from './DisplaySection';
import { FormSection } from './FormSection';
import { MetricFormFrame } from './MetricFormFrame';
import { MetricFormNotices } from './MetricFormNotices';
import { TargetsSection } from './TargetsSection';
import type { MetricFormModel } from './useMetricForm';

/** The form on the left, what its definition gives on the right. Save and its errors stay in view while it scrolls. */
export function MetricFormView({ form }: { form: MetricFormModel }) {
  const { original, fields, check, baseTable, components, canEditDefinition, createsPending, preview, saving, canSave, refusal } = form;
  const { control, values } = fields;
  const isEditing = original !== undefined;
  return (
    <MetricFormFrame
      isEditing={isEditing}
      actions={
        <>
          <Button disabled={saving} onClick={form.onCancel}>
            Cancel
          </Button>
          <Button type="primary" loading={saving} disabled={!canSave} onClick={form.onSave}>
            Save
          </Button>
        </>
      }
    >
      {refusal && <Alert type="error" showIcon className="mb-4 shrink-0" title="The metric could not be saved" description={refusal} />}
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto lg:flex-row">
        <Form component={false} layout="vertical" disabled={saving}>
          <div className="flex min-w-0 flex-1 flex-col gap-4 self-start pb-6">
            <MetricFormNotices metric={original?.metric} />
            <BasicsSection fields={fields} isEditing={isEditing} />
            <DefinitionSection
              fields={fields}
              check={check}
              baseTable={baseTable}
              components={components}
              canEditDefinition={canEditDefinition}
              createsPending={createsPending}
              original={original}
            />
            <DisplaySection control={control} format={values.format} />
            <DescriptionSection control={control} />
            <TargetsSection control={control} />
          </div>
        </Form>
        {canEditDefinition && (
          <aside className="w-full shrink-0 self-start pb-6 lg:sticky lg:top-0 lg:w-[380px]">
            <FormSection title="Preview">
              <MetricPreviewPanel {...preview} />
            </FormSection>
          </aside>
        )}
      </div>
    </MetricFormFrame>
  );
}
