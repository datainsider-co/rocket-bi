import { describe, expect, it } from 'vitest';
import { columnSuggestions, formulaHelp, formulaSourceOf, isCompleteSource, sameSource } from './formula.utils';
import { aForm } from './testing';

const COLUMNS = ['amount', 'discount', 'amount_net', 'net_amount', 'qty'];
const names = (formula: string, caret = formula.length) => columnSuggestions(formula, caret, COLUMNS).map(item => item.column);

describe('columnSuggestions', () => {
  it('suggests for the word at the caret, those starting with it first', () => {
    expect(names('amo')).toEqual(['amount', 'amount_net', 'net_amount']);
    expect(names('qty * disc')).toEqual(['discount']);
  });

  it('ignores case', () => {
    expect(names('DISC')).toEqual(['discount']);
  });

  it('does not suggest the word already typed', () => {
    expect(names('amount')).toEqual(['amount_net', 'net_amount']);
  });

  it.each(['', 'amount ', 'amount - ', '12', '1.5', '(', 'zzz'])('suggests nothing after %j', formula => {
    expect(names(formula)).toEqual([]);
  });

  it('replaces only the word, and puts the caret after it', () => {
    expect(columnSuggestions('qty * dis + amount', 9, COLUMNS)).toEqual([{ column: 'discount', formula: 'qty * discount + amount', caret: 14 }]);
  });

  it('replaces the rest of the word too when the caret is inside', () => {
    expect(columnSuggestions('qty * disco', 8, COLUMNS)[0]?.formula).toBe('qty * discount');
  });

  it('keeps the table before a dot', () => {
    expect(columnSuggestions('orders.dis', 10, COLUMNS)[0]?.formula).toBe('orders.discount');
  });

  it.each([
    ['`dis', 4, 'discount'],
    ['`dis`', 4, 'discount'],
    ['"dis" * 2', 4, 'discount * 2']
  ])('takes the quotes of %s with the word', (formula, caret, result) => {
    expect(columnSuggestions(formula, caret, COLUMNS)[0]?.formula).toBe(result);
  });

  it('suggests a limited number of columns', () => {
    const many = Array.from({ length: 100 }, (_, index) => `col_${index}`);

    expect(columnSuggestions('col', 3, many)).toHaveLength(20);
  });
});

describe('formula sources', () => {
  it('are the formula on its table, without spaces around', () => {
    expect(formulaSourceOf(aForm({ formula: ' amount ' }))).toEqual({ dbName: 'sales', tblName: 'orders', formula: 'amount' });
  });

  it('are the same only when all three are', () => {
    const source = formulaSourceOf(aForm());

    expect(sameSource(source, { ...source })).toBe(true);
    expect(sameSource(source, { ...source, formula: 'qty' })).toBe(false);
    expect(sameSource(source, { ...source, tblName: 'returns' })).toBe(false);
    expect(sameSource(source, { ...source, dbName: 'other' })).toBe(false);
  });

  it.each([{ dbName: '' }, { tblName: '' }, { formula: '  ' }])('have nothing to check with %j', change => {
    expect(isCompleteSource(formulaSourceOf(aForm(change)))).toBe(false);
    expect(isCompleteSource(formulaSourceOf(aForm()))).toBe(true);
  });
});

describe('formulaHelp', () => {
  it('says what COUNT counts', () => {
    expect(formulaHelp('COUNT')).toMatchObject({ placeholder: 'order_id' });
    expect(formulaHelp('COUNT').hint).toMatch(/rows/);
    expect(formulaHelp('COUNT_DISTINCT').hint).toMatch(/different/);
    expect(formulaHelp('SUM').placeholder).toBe('amount - discount');
  });
});
