import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { JsonObject } from '@/core/json/json';
import type { TableHeader } from '@/core/query/VisualizationResponse';
import type { VizOptions } from '@/core/query/vizOptions';
import { columnDecorationsOf } from './columnDecorations';

const field = (name: string) => ({ class_name: 'table_field', db_name: 'sample_v2', tbl_name: 'sales', field_name: name });
const baseOn = (name: string) => ({ className: 'table_field', dbName: 'sample_v2', tblName: 'sales', fieldName: name });
const header = (key: string, formatterKey = ''): TableHeader => ({ key, label: key, isGroupBy: false, isTextLeft: false, formatterKey, children: [] });

const column = { name: 'total_revenue', function: { class_name: 'sum', field: field('total_revenue') } };
const scale = { min: { color: '#000000' }, max: { color: '#ffffff' } };
const minMaxValues = [
  { valueName: 'total_revenue', min: 0, max: 100 },
  { valueName: 'hiddenName', min: 0, max: 10 }
];

/** The decoration of total_revenue; the server returned the formatters of `returned` in the column `hidden`. */
function decorationOf(formatting: JsonObject, returned: readonly string[] = ['background', 'color', 'icon']) {
  const keys = returned.map(part => `totalRevenue_${part}`);
  return columnDecorationsOf({
    options: { conditionalFormatting: { totalRevenue: formatting } } as VizOptions,
    columnOf: () => ({ name: 'total_revenue', column }),
    minMaxValues,
    formatters: keys.map(key => ({ name: 'hiddenName', formatter_key: key })),
    formatterOf: (_header, key) => (keys.includes(key) ? header('hidden', key) : undefined)
  })(header('own'));
}

const byProfit = { enabled: true, formatType: 'scale', applyTo: 'values_only', summarization: 'sum', baseOnField: baseOn('total_profit'), scale };

describe('columnDecorationsOf', () => {
  it("colors a cell by its formatter column's value, in that column's range", () => {
    expect(decorationOf({ backgroundColor: byProfit }).cellStyle?.('100', { hidden: '5' })).toEqual({ backgroundColor: 'rgb(128, 128, 128)' });
  });

  it("colors by the cell itself when formatted by the column's own field and function", () => {
    const own = { ...byProfit, baseOnField: baseOn('total_revenue') };
    expect(decorationOf({ backgroundColor: own }).cellStyle?.('100', { hidden: '0' })).toEqual({ backgroundColor: 'rgb(255, 255, 255)' });
  });

  it('reads the formatter for another function of the own field', () => {
    const count = { ...byProfit, baseOnField: baseOn('total_revenue'), summarization: 'count' };
    expect(decorationOf({ backgroundColor: count }).cellStyle?.('100', { hidden: '0' })).toEqual({ backgroundColor: 'rgb(0, 0, 0)' });
  });

  it('takes a field value as the color', () => {
    const byValue = { ...byProfit, formatType: 'fieldValue', summarization: 'first' };
    const { cellStyle } = decorationOf({ backgroundColor: byValue, color: byValue });
    expect(cellStyle?.('1', { hidden: '#ff0000' })).toEqual({ backgroundColor: '#ff0000', color: '#ff0000' });
    expect(cellStyle?.('1', { hidden: null })).toEqual({});
  });

  it("shows the icon of the formatter's rule", () => {
    const rules = { iconRules: [{ firstCondition: { conditionType: 'is', value: '5' }, value: '✅' }] };
    const { render: renderCell } = decorationOf({ icon: { ...byProfit, formatType: 'rules', rules } });
    render(<div>{renderCell?.('1', 'one', { hidden: '5' })}</div>);
    expect(screen.getByText('✅')).toBeInTheDocument();
    expect(screen.getByText('one')).toBeInTheDocument();
  });

  it('shows a field value as an image, and none for an empty one', () => {
    const { render: renderCell } = decorationOf({ icon: { ...byProfit, formatType: 'fieldValue', summarization: 'first' } });
    const { container, rerender } = render(<div>{renderCell?.('1', 'one', { hidden: 'https://example.com/a.png' })}</div>);
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://example.com/a.png');
    rerender(<div>{renderCell?.('1', 'one', { hidden: '' })}</div>);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('one')).toBeInTheDocument();
  });

  it('leaves the cells alone when the server returned no formatter, or for totals only', () => {
    const missing = decorationOf({ backgroundColor: byProfit, icon: byProfit }, []);
    expect([missing.cellStyle, missing.render]).toEqual([undefined, undefined]);
    const totals = { ...byProfit, applyTo: 'totals_only' };
    const totalsOnly = decorationOf({ backgroundColor: totals, color: { ...totals, baseOnField: baseOn('total_revenue') }, icon: totals });
    expect([totalsOnly.cellStyle, totalsOnly.render]).toEqual([undefined, undefined]);
  });

  it("draws data bars from the column's own value", () => {
    const { render: renderCell } = decorationOf({ dataBar: { enabled: true } });
    const { container } = render(<div>{renderCell?.('40', '40', { hidden: '5' })}</div>);
    expect(container.querySelector('.table-cell__bar-part')).toHaveStyle({ width: '40%' });
  });
});
