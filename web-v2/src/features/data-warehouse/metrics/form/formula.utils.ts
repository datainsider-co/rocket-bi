import type { Aggregation, MeasureExpr } from '@/core/semantic/MetricDefinition';
import type { MetricFormValues } from './metricForm.utils';

/** A formula on a table. What the server reads from one says nothing about another. */
export interface FormulaSource {
  readonly dbName: string;
  readonly tblName: string;
  readonly formula: string;
}

export function formulaSourceOf({ dbName, tblName, formula }: Pick<MetricFormValues, 'dbName' | 'tblName' | 'formula'>): FormulaSource {
  return { dbName, tblName, formula: formula.trim() };
}

export function sameSource(a: FormulaSource, b: FormulaSource): boolean {
  return a.dbName === b.dbName && a.tblName === b.tblName && a.formula === b.formula;
}

/** Whether there is a formula and a table to read it on. */
export function isCompleteSource({ dbName, tblName, formula }: FormulaSource): boolean {
  return dbName !== '' && tblName !== '' && formula !== '';
}

/** What the server says of the formula on screen. */
export interface MeasureCheck {
  /** The formula read; only when it is right. */
  readonly measure?: MeasureExpr;
  /** What is wrong with the formula, or why it could not be checked. */
  readonly error?: string;
  readonly checking: boolean;
  /** Asks again, when the server could not answer. */
  readonly retry?: () => void;
}

export interface ColumnSuggestion {
  readonly column: string;
  /** The whole formula with the column in place of the word. */
  readonly formula: string;
  /** Where the caret goes: after the column. */
  readonly caret: number;
}

const MAX_SUGGESTIONS = 20;
const WORD_CHAR = /[\p{L}\p{N}_]/u;
const QUOTES = ['`', '"'];

/** The word around `caret`, with the quotes it is in: columns the formula takes need none. */
function wordAt(formula: string, caret: number): { start: number; end: number; typed: string; word: string } {
  let start = caret;
  let end = caret;
  while (start > 0 && WORD_CHAR.test(formula.charAt(start - 1))) start -= 1;
  while (end < formula.length && WORD_CHAR.test(formula.charAt(end))) end += 1;
  const quote = formula.charAt(start - 1);
  const isQuoted = QUOTES.includes(quote);
  return {
    start: isQuoted ? start - 1 : start,
    end: isQuoted && formula.charAt(end) === quote ? end + 1 : end,
    typed: formula.slice(start, caret),
    word: formula.slice(start, end)
  };
}

/** The columns the word at the caret may become, those it starts first. None for a number or between words. */
export function columnSuggestions(formula: string, caret: number, columns: readonly string[]): ColumnSuggestion[] {
  const { start, end, typed, word } = wordAt(formula, caret);
  if (typed === '' || /^\d/.test(typed)) return [];
  const query = typed.toLowerCase();
  const matches = columns.filter(column => column !== word && column.toLowerCase().includes(query));
  const isPrefix = (column: string) => column.toLowerCase().startsWith(query);
  return [...matches.filter(isPrefix), ...matches.filter(column => !isPrefix(column))].slice(0, MAX_SUGGESTIONS).map(column => ({
    column,
    formula: formula.slice(0, start) + column + formula.slice(end),
    caret: start + column.length
  }));
}

/** What to type for an aggregation: COUNT takes a column, which is easy to miss. */
export function formulaHelp(aggregation: Aggregation): { readonly placeholder: string; readonly hint: string } {
  switch (aggregation) {
    case 'COUNT':
      return { placeholder: 'order_id', hint: 'Counts the rows where this has a value: pick a column that is always filled, such as an id.' };
    case 'COUNT_DISTINCT':
      return { placeholder: 'customer_id', hint: 'Counts the different values of this, usually one column.' };
    default:
      return { placeholder: 'amount - discount', hint: 'Columns of the table and numbers with + - * / and parentheses.' };
  }
}
