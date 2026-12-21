import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, InputNumber, Select, Table, Typography } from 'antd';
import { useFieldArray, type Control, type FieldArrayWithId } from 'react-hook-form';
import { FormField } from '@/shared/form/FormField';
import { DayInput } from './DayInput';
import { FormSection } from './FormSection';
import type { MetricFormValues, TargetValues } from './metricForm.utils';

type Row = FieldArrayWithId<MetricFormValues, 'targets'>;

const GRAINS = ['day', 'week', 'month', 'quarter', 'year'].map(value => ({ value, label: `Per ${value}` }));
const NEW_TARGET: TargetValues = { grain: 'month', value: null, validFrom: '', validTo: '' };

/** The goals of the metric, one a row, each for a length of time and optionally between two days. */
export function TargetsSection({ control }: { control: Control<MetricFormValues> }) {
  const { fields: rows, append, remove } = useFieldArray({ control, name: 'targets' });
  const dayColumn = (name: 'validFrom' | 'validTo', title: string) => ({
    key: name,
    title,
    render: (_: unknown, _row: Row, index: number) => (
      <FormField
        control={control}
        name={`targets.${index}.${name}`}
        className="mb-0"
        render={({ value, onChange }) => <DayInput label={`${title} of target ${index + 1}`} value={value} onChange={onChange} />}
      />
    )
  });
  return (
    <FormSection title="Targets">
      {rows.length > 0 && (
        <Table<Row>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={rows}
          scroll={{ x: 620 }}
          columns={[
            {
              key: 'grain',
              title: 'Period',
              width: 140,
              render: (_, _row, index) => (
                <FormField
                  control={control}
                  name={`targets.${index}.grain`}
                  className="mb-0"
                  render={field => <Select {...field} aria-label={`Period of target ${index + 1}`} options={GRAINS} />}
                />
              )
            },
            {
              key: 'value',
              title: 'Value',
              render: (_, _row, index) => (
                <FormField
                  control={control}
                  name={`targets.${index}.value`}
                  className="mb-0"
                  render={field => <InputNumber<number> {...field} aria-label={`Value of target ${index + 1}`} className="w-full" />}
                />
              )
            },
            dayColumn('validFrom', 'From'),
            dayColumn('validTo', 'To'),
            {
              key: 'remove',
              width: 48,
              render: (_, _row, index) => (
                <Button type="text" size="small" danger icon={<DeleteOutlined />} aria-label={`Remove target ${index + 1}`} onClick={() => remove(index)} />
              )
            }
          ]}
        />
      )}
      <div className="my-3 flex items-center gap-3">
        <Button icon={<PlusOutlined />} onClick={() => append(NEW_TARGET)}>
          Add target
        </Button>
        {rows.length === 0 && <Typography.Text type="secondary">No targets: there is nothing to compare the value with.</Typography.Text>}
      </div>
    </FormSection>
  );
}
