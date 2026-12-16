import type { TableSchema } from '@/core/schema/SchemaService';
import type { Metric, MetricDetail } from '@/core/semantic/Metric';
import type { MetricDefinition } from '@/core/semantic/MetricDefinition';
import type { MetricUsage } from '@/core/semantic/SemanticResults';
import type { MonthValue } from '../value/monthValue.utils';

/** Display names by id of the metrics a ratio can divide. One that is not there is gone. */
export type MetricNames = ReadonlyMap<number, string>;

/** A definition with what it takes to read it and what it is worth. */
export interface DefinitionState {
  /** `undefined` when this client can't read it. */
  readonly definition?: MetricDefinition;
  /** The base table, once loaded, for the names of the columns in the filters. */
  readonly table?: TableSchema;
  readonly value: MonthValue;
}

/** What breaks when the metric is deleted: widgets linked to it and ratios it is a part of. */
export interface MetricDependents {
  readonly usages?: readonly MetricUsage[];
  readonly ratios?: readonly Metric[];
  /** Why the last load of either failed. */
  readonly error: unknown;
  readonly isFetching: boolean;
  readonly onReload: () => void;
}

export interface MetricDetailState {
  readonly detail: MetricDetail;
  readonly metricNames: MetricNames;
  readonly isAdmin: boolean;
  readonly running: DefinitionState;
  /** The edit waiting for approval; unset for anyone but admins. */
  readonly pending?: DefinitionState;
  readonly dependents: MetricDependents;
}

export interface MetricDetailActions {
  readonly isCertifying: boolean;
  readonly isDiscarding: boolean;
  readonly onCertify: () => void;
  readonly onDiscardPending: () => void;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}
