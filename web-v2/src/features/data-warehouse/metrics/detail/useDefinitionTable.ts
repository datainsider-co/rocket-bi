import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SchemaService, type TableSchema } from '@/core/schema/SchemaService';
import type { MetricDefinition } from '@/core/semantic/MetricDefinition';
import { databaseQueryOptions } from '@/shared/schema/schemaQueries';
import { tableOfDefinition } from './metricDetail.utils';

/**
 * The definition's table, to name the columns of its filters; not asked for without filters. A table that is loading,
 * gone or not the user's to read is stood in for (`tableOfDefinition`): no reason to fail the page.
 */
export function useDefinitionTable(definition: MetricDefinition | undefined): TableSchema | undefined {
  const service = useDi(SchemaService);
  const simple = definition?.kind === 'simple' ? definition : undefined;
  const { data: database } = useQuery({
    ...databaseQueryOptions(service, simple?.dbName ?? ''),
    enabled: simple !== undefined && simple.filters.length > 0
  });
  return simple && tableOfDefinition(simple, database);
}
