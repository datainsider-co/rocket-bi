import { Typography } from 'antd';
import type { TableSchema } from '@/core/schema/SchemaService';
import type { MetricDefinition } from '@/core/semantic/MetricDefinition';
import { definitionSummary } from '../metrics.utils';
import type { MetricNames } from './metricDetail.types';
import { definitionDetailText } from './metricDetail.utils';

interface DefinitionTextViewProps {
  definition: MetricDefinition | undefined;
  table?: TableSchema;
  metricNames: MetricNames;
}

/** A definition in two lines: the formula, then the table, the filters and the time field, where versions may differ too. */
export function DefinitionTextView({ definition, table, metricNames }: DefinitionTextViewProps) {
  const detail = definitionDetailText(definition, table);
  return (
    <div className="min-w-0 break-words">
      <div>{definition ? definitionSummary(definition, metricNames) : "This definition can't be read"}</div>
      {detail && <Typography.Text type="secondary">{detail}</Typography.Text>}
    </div>
  );
}
