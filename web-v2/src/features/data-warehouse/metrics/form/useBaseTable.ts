import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SchemaService, type TableSchema } from '@/core/schema/SchemaService';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { databaseQueryOptions, databasesQueryOptions } from '@/shared/schema/schemaQueries';
import { plainTableOf, tableOptions, type SelectOption } from './baseTable.utils';

/** What a select offers, and how loading it went. */
export interface SelectSource<T = string> {
  readonly options: readonly SelectOption<T>[];
  readonly loading: boolean;
  readonly error?: string;
  readonly retry: () => void;
}

export interface BaseTable {
  readonly databases: SelectSource;
  readonly tables: SelectSource;
  /** The table picked, with the columns a metric can use; none while it loads or when it is gone. */
  readonly table?: TableSchema;
  /** The table picked is not in the database. */
  readonly isMissing: boolean;
}

/** The databases, the tables of the one picked and the columns of the table picked. */
export function useBaseTable(dbName: string, tblName: string): BaseTable {
  const service = useDi(SchemaService);
  const databases = useQuery(databasesQueryOptions(service));
  const schema = useQuery({ ...databaseQueryOptions(service, dbName), enabled: dbName !== '' });
  const found = schema.data?.tables.find(table => table.name === tblName);
  const table = useMemo(() => found && plainTableOf(found), [found]);

  return {
    databases: {
      options: (databases.data ?? []).map(({ name, displayName }) => ({ value: name, label: displayName })),
      loading: databases.isLoading,
      error: databases.isError ? toErrorMessage(databases.error) : undefined,
      retry: () => void databases.refetch()
    },
    tables: {
      options: tableOptions(schema.data?.tables),
      loading: schema.isLoading,
      error: schema.isError ? toErrorMessage(schema.error) : undefined,
      retry: () => void schema.refetch()
    },
    table,
    isMissing: tblName !== '' && schema.data !== undefined && !found
  };
}
