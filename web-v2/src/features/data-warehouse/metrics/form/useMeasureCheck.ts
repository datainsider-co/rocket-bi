import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useDi } from '@/app/di/DiContext';
import { SemanticService } from '@/core/semantic/SemanticService';
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue';
import { isApiError } from '@/shared/http/ApiError';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { formulaSourceOf, isCompleteSource, sameSource, type FormulaSource, type MeasureCheck } from './formula.utils';

/** Formulas tried while typing are not worth keeping for long. */
const CHECK_GC_MS = 60_000;

/** The server refused the formula itself: asking again gives the same answer. */
function isRefusal(error: unknown): boolean {
  return isApiError(error) && error.status >= 400 && error.status < 500;
}

/**
 * Has the server read a formula once typing pauses. The query is keyed by the formula and its table as they are now,
 * so an answer can only ever be about what is on screen; changing either drops the request in flight at once.
 */
export function useMeasureCheck({ dbName, tblName, formula }: FormulaSource, delayMs = 300): MeasureCheck {
  const service = useDi(SemanticService);
  const source = useMemo(() => formulaSourceOf({ dbName, tblName, formula }), [dbName, tblName, formula]);
  const settled = useDebouncedValue(source, delayMs);
  const isComplete = isCompleteSource(source);
  const query = useQuery({
    queryKey: ['semantic-measure', source],
    queryFn: ({ signal }) => service.parseMeasure(source.dbName, source.tblName, source.formula, signal),
    enabled: isComplete && sameSource(source, settled),
    gcTime: CHECK_GC_MS
  });

  if (!isComplete) return { checking: false };
  if (query.isError) {
    const failure = { checking: false, error: toErrorMessage(query.error) };
    return isRefusal(query.error) ? failure : { ...failure, retry: () => void query.refetch() };
  }
  return query.data ? { checking: false, measure: query.data } : { checking: true };
}
