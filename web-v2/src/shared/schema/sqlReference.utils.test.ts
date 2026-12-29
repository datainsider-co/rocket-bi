import { describe, expect, it } from 'vitest';
import { columnReference, escapeIdentifier, tableReference } from './sqlReference.utils';

describe('escapeIdentifier', () => {
  it('quotes names that are not plain words', () => {
    expect(escapeIdentifier('total_profit')).toBe('total_profit');
    expect(escapeIdentifier('Total Profit')).toBe('`Total Profit`');
  });
});

describe('references', () => {
  it('names a table and a column, with backticks where needed', () => {
    expect(tableReference('dw0_probe', 'products')).toBe('dw0_probe.products');
    expect(tableReference('dw0_probe', 'big qty')).toBe('dw0_probe.`big qty`');
    expect(columnReference('products', 'unit price')).toBe('products.`unit price`');
  });
});
