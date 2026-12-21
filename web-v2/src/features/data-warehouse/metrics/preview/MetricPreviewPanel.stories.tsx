import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App, ConfigProvider, Select } from 'antd';
import { DiProvider } from '@/app/di/DiContext';
import { ThemeProvider } from '@/app/theme/ThemeContext';
import { createContainer } from '@/core/di/Container';
import { AGGREGATIONS, type Aggregation, type SimpleDefinition } from '@/core/semantic/MetricDefinition';
import { SemanticService } from '@/core/semantic/SemanticService';
import type { SemanticQueryResult } from '@/core/semantic/SemanticResults';
import { MetricPreviewPanel } from './MetricPreviewPanel';

interface PlaygroundProps {
  /** What the server answers. */
  answer: 'values' | 'gaps' | 'no data' | 'some months fail' | 'error';
  timeField: boolean;
  format: 'number' | 'percent' | 'currency:USD' | 'currency:VND';
  /** Compare with a certified metric. */
  comparison: boolean;
  complete: boolean;
}

const valueResult = (value: number | null): SemanticQueryResult => ({ headers: ['preview'], records: [[value]] });

/** Answers after a second with a value made up from the month and the aggregation. */
async function previewAnswer(answer: PlaygroundProps['answer'], aggregation: Aggregation, month: number): Promise<SemanticQueryResult> {
  await new Promise(resolve => setTimeout(resolve, 1000));
  if (answer === 'error') throw new Error("column 'cost' not found in sales.orders at position 16");
  if (answer === 'some months fail' && month % 3 === 0) throw new Error('The query took too long');
  if (answer === 'no data' || (answer === 'gaps' && month % 3 === 0)) return valueResult(null);
  return valueResult(1_200_000 + 90_000 * ((month * 5) % 7) + 150_000 * AGGREGATIONS.indexOf(aggregation));
}

/** The panel beside a one-field form: picking another function shows how the old numbers stay until the new ones are in. */
function Playground({ answer, timeField, format, comparison, complete }: PlaygroundProps) {
  const [aggregation, setAggregation] = useState<Aggregation>('SUM');
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  const [container] = useState(() =>
    createContainer([
      di =>
        di.bindValue(SemanticService, {
          preview: ({ definition, timeRange }) =>
            previewAnswer(answer, definition.kind === 'simple' ? definition.aggregation : 'SUM', Number(timeRange?.from.slice(5, 7) ?? 1)),
          query: async () => valueResult(1_250_000)
        } as Partial<SemanticService> as SemanticService)
    ])
  );
  const definition: SimpleDefinition = {
    kind: 'simple',
    dbName: 'sales',
    tblName: 'orders',
    measure: { kind: 'column', column: 'amount' },
    aggregation,
    filters: [],
    timeField: timeField ? 'created_at' : undefined
  };
  return (
    <DiProvider container={container}>
      <QueryClientProvider client={queryClient}>
        <div style={{ width: 400, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <Select aria-label="Function" value={aggregation} onChange={setAggregation} options={AGGREGATIONS.map(value => ({ value }))} />
          <MetricPreviewPanel definition={complete ? definition : undefined} format={format} runningMetricId={comparison ? 7 : undefined} />
        </div>
      </QueryClientProvider>
    </DiProvider>
  );
}

const meta = {
  title: 'Data warehouse/MetricPreviewPanel',
  component: Playground,
  args: { answer: 'values', timeField: true, format: 'currency:USD', comparison: false, complete: true },
  argTypes: {
    answer: { control: 'select', options: ['values', 'gaps', 'no data', 'some months fail', 'error'] },
    format: { control: 'select', options: ['number', 'percent', 'currency:USD', 'currency:VND'] }
  },
  // A control other than the form's own starts over, with nothing answered yet.
  render: args => <Playground key={`${args.answer} ${args.comparison}`} {...args} />
} satisfies Meta<typeof Playground>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A new metric with a time field: the last full month and the six months before this one. */
export const Simple: Story = {};

/** An edit of a certified metric. */
export const Comparison: Story = { args: { comparison: true } };

/** Without a time field: one value over all data. */
export const AllData: Story = { args: { timeField: false } };

/** The dark theme on its own: nested in the light one of the preview it would keep its text colors. */
export const Dark: Story = {
  args: { comparison: true },
  decorators: [
    Story => (
      <ConfigProvider theme={{ inherit: false }}>
        <ThemeProvider initialMode="dark">
          <App style={{ padding: 24, background: '#141414' }}>
            <Story />
          </App>
        </ThemeProvider>
      </ConfigProvider>
    )
  ]
};

export const MonthsWithoutData: Story = { args: { answer: 'gaps' } };

export const NoData: Story = { args: { answer: 'no data' } };

export const SomeMonthsFail: Story = { args: { answer: 'some months fail' } };

/** A formula the server refuses. */
export const Failed: Story = { args: { answer: 'error' } };

export const Incomplete: Story = { args: { complete: false } };
