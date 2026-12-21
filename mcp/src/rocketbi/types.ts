/** JSON the RocketBI API returns, in its own snake_case. */

export type JsonObject = Record<string, unknown>;

export interface CatalogColumn {
  name: string;
  type: string;
  description: string;
  display_name?: string | null;
  synonyms: string[];
}

export interface CatalogTable {
  db_name: string;
  tbl_name: string;
  columns: CatalogColumn[];
}

export interface MetricTarget {
  grain: string;
  value: number;
  valid_from?: string | null;
  valid_to?: string | null;
}

/** An item of `GET /semantic/catalog`: a certified metric and the tables it can be grouped by. */
export interface CatalogMetric {
  id: number;
  name: string;
  display_name: string;
  description: string;
  synonyms: string[];
  format?: string | null;
  direction: string;
  targets: MetricTarget[];
  tables: CatalogTable[];
}

/** `POST /semantic/query` */
export interface SemanticQueryResponse {
  headers: string[];
  records: unknown[][];
  query_setting?: JsonObject | null;
  unsavable_reason?: string | null;
}

export function tableName(t: CatalogTable): string {
  return `${t.db_name}.${t.tbl_name}`;
}
