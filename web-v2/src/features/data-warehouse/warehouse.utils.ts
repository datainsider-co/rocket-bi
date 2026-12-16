import { parseIdParam } from '@/shared/routing/idParam';

/** Pages of the Data Warehouse, at v1's paths (`Router.ts`); Metrics is new in v2. Data Cook is under the same menu but is Phase 7. */
export const WarehouseSection = {
  Databases: 'databases',
  Schema: 'schema',
  QueryEditor: 'query-editor',
  Relationship: 'relationship',
  Metrics: 'metrics'
} as const;

export type WarehouseSection = (typeof WarehouseSection)[keyof typeof WarehouseSection];

export const WAREHOUSE_PATH = '/data-warehouse';

/** The database listing. v1 also had `/databases/trash`, but the server has no trash (`DATA_WAREHOUSE.md`, DW0). */
export const DATABASES_PATH = `${WAREHOUSE_PATH}/databases/all`;

export const METRICS_PATH = `${WAREHOUSE_PATH}/metrics`;
export const NEW_METRIC_PATH = `${METRICS_PATH}/new`;

export interface WarehouseSectionConfig {
  readonly key: WarehouseSection;
  /** Page title, as v1's header showed it. */
  readonly title: string;
  /** v1 icon font class. */
  readonly icon: string;
  readonly path: string;
}

const SECTIONS: Readonly<Record<WarehouseSection, WarehouseSectionConfig>> = {
  [WarehouseSection.Databases]: { key: WarehouseSection.Databases, title: 'All Databases', icon: 'di-icon-database', path: DATABASES_PATH },
  [WarehouseSection.Schema]: { key: WarehouseSection.Schema, title: 'Schema', icon: 'di-icon-schema', path: `${WAREHOUSE_PATH}/schema` },
  [WarehouseSection.QueryEditor]: {
    key: WarehouseSection.QueryEditor,
    title: 'Query Analysis',
    icon: 'di-icon-query-editor',
    path: `${WAREHOUSE_PATH}/query-editor`
  },
  [WarehouseSection.Relationship]: {
    key: WarehouseSection.Relationship,
    title: 'Relationship',
    icon: 'di-icon-relationship',
    path: `${WAREHOUSE_PATH}/relationship`
  },
  [WarehouseSection.Metrics]: { key: WarehouseSection.Metrics, title: 'Metrics', icon: 'di-icon-statistics', path: METRICS_PATH }
};

export function getWarehouseSection(key: WarehouseSection): WarehouseSectionConfig {
  return SECTIONS[key];
}

export function metricPath(id: number): string {
  return `${METRICS_PATH}/${id}`;
}

export function metricEditPath(id: number): string {
  return `${metricPath(id)}/edit`;
}

/** The `:id` of a metric's page. Only what `metricPath` writes, a bare positive id: there is no `<slug>-<id>` form. */
export function metricIdFromParam(param: string | undefined): number | undefined {
  const id = parseIdParam(param);
  return id && String(id) === param ? id : undefined;
}
