import { Descriptions } from 'antd';
import type { TableSchema } from '@/core/schema/SchemaService';
import type { MetricDefinition } from '@/core/semantic/MetricDefinition';
import { EmptyData } from '@/shared/status/EmptyData';
import { filterText } from '../metricFilterText.utils';
import type { MetricNames } from './metricDetail.types';
import { formulaOf, tableOfDefinition } from './metricDetail.utils';
import { MetricLinkView } from './MetricLinkView';

interface DefinitionViewProps {
  definition: MetricDefinition | undefined;
  /** To name the columns of the filters; without it they are called as the definition calls them. */
  table?: TableSchema;
  metricNames: MetricNames;
}

/** Everything the running definition says. */
export function DefinitionView({ definition, table, metricNames }: DefinitionViewProps) {
  if (!definition) return <EmptyData>This metric's definition can't be read</EmptyData>;
  if (definition.kind === 'ratio') {
    return (
      <Descriptions
        size="small"
        column={1}
        items={[
          { key: 'numerator', label: 'Numerator', children: <MetricLinkView id={definition.numeratorId} metricNames={metricNames} /> },
          { key: 'denominator', label: 'Denominator', children: <MetricLinkView id={definition.denominatorId} metricNames={metricNames} /> }
        ]}
      />
    );
  }
  return (
    <Descriptions
      size="small"
      column={1}
      items={[
        { key: 'formula', label: 'Formula', children: formulaOf(definition) },
        { key: 'table', label: 'Table', children: `${definition.dbName}.${definition.tblName}` },
        { key: 'filters', label: 'Filters', children: filterText(definition.filters, table ?? tableOfDefinition(definition)) || 'None' },
        { key: 'time', label: 'Time field', children: definition.timeField ?? 'None' }
      ]}
    />
  );
}
