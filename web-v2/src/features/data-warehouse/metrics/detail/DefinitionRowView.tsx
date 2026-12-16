import { MonthValueView } from '../value/MonthValueView';
import { DefinitionTextView } from './DefinitionTextView';
import type { DefinitionState, MetricNames } from './metricDetail.types';

interface DefinitionRowViewProps {
  label: string;
  state: DefinitionState;
  metricNames: MetricNames;
  format?: string;
}

/** One row of a three column grid: which definition, what it says, what it is worth. */
export function DefinitionRowView({ label, state, metricNames, format }: DefinitionRowViewProps) {
  return (
    <>
      <span>{label}</span>
      <DefinitionTextView definition={state.definition} table={state.table} metricNames={metricNames} />
      <span className="text-right">
        <MonthValueView month={state.value} format={format} />
      </span>
    </>
  );
}
