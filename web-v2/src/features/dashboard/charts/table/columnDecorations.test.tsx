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

interface TotalCase {
  /** The column's header, with its total. */
  shown?: TableHeader;
  /** The total of the formatter column. */
  hiddenTotal?: string;
  fieldFormatting?: JsonObject;
}

/** The decoration of total_revenue; the server returned the formatters of `returned` in the column `hidden`. */
function decorationOf(formatting: JsonObject, returned: readonly string[] = ['background', 'color', 'icon'], queried: JsonObject = column, { shown = header('own'), hiddenTotal, fieldFormatting = {} }: TotalCase = {}) {
  const keys = returned.map(part => `totalRevenue_${part}`);
  return columnDecorationsOf({
    options: { conditionalFormatting: { totalRevenue: formatting }, fieldFormatting: { totalRevenue: fieldFormatting } } as VizOptions,
    columnOf: () => ({ name: 'total_revenue', column: queried }),
    minMaxValues,
    formatters: keys.map(key => ({ name: 'hiddenName', formatter_key: key })),
    formatterOf: (_header, key) => (keys.includes(key) ? { ...header('hidden', key), total: hiddenTotal } : undefined)
  })(shown);
}

const byProfit = { enabled: true, formatType: 'scale', applyTo: 'values_only', summarization: 'sum', baseOnField: baseOn('total_profit'), scale };

describe('columnDecorationsOf', () => {
  it("styles a column's total by its field formatting, only when it applies to totals", () => {
    const totalStyleOf = (formatting: JsonObject) =>
      columnDecorationsOf({
        options: { fieldFormatting: { totalRevenue: { style: { color: '#111' }, ...formatting } } } as VizOptions,
        columnOf: () => ({ name: 'total_revenue', column })
      })(header('own')).totalStyle;
    expect(totalStyleOf({ applyTotals: true })).toEqual({ color: '#111' });
    expect(totalStyleOf({ applyValues: true })).toBeUndefined();
  });

  it("colors a cell by its formatter column's value, in that column's range", () => {
    expect(decorationOf({ backgroundColor: byProfit }).cellStyle?.('100', { hidden: '5' })).toEqual({ backgroundColor: 'rgb(128, 128, 128)' });
  });

  it("colors by the cell itself when formatted by the column's own field and function", () => {
    const own = { ...byProfit, baseOnField: baseOn('total_revenue') };
    expect(decorationOf({ backgroundColor: own }).cellStyle?.('100', { hidden: '0' })).toEqual({ backgroundColor: 'rgb(255, 255, 255)' });
  });

  describe('on the own field by another function than the column (avg, formatted by sum)', () => {
    const rules = (key: string, value: string) => ({ formatType: 'rules', rules: { [key]: [{ firstCondition: { conditionType: 'is', value: '100' }, value }] } });
    const bySum = { ...byProfit, baseOnField: baseOn('total_revenue') };
    const formatting = { backgroundColor: bySum, color: { ...bySum, ...rules('colorRules', '#ff0000') }, icon: { ...bySum, ...rules('iconRules', '✅') } };
    const avg = { ...column, function: { ...column.function, class_name: 'avg' } };

    it("colors by the column's own value when the server returned no formatter", () => {
      const { cellStyle, render: renderCell } = decorationOf(formatting, [], avg);
      expect(cellStyle?.('100', {})).toEqual({ backgroundColor: 'rgb(255, 255, 255)', color: '#ff0000' });
      render(<div>{renderCell?.('100', 'one', {})}</div>);
      expect(screen.getByText('✅')).toBeInTheDocument();
    });

    it("colors by the formatter's value when the server returned it", () => {
      const { cellStyle, render: renderCell } = decorationOf(formatting, undefined, avg);
      expect(cellStyle?.('100', { hidden: '0' })).toEqual({ backgroundColor: 'rgb(0, 0, 0)' });
      render(<div>{renderCell?.('100', 'one', { hidden: '0' })}</div>);
      expect(screen.queryByText('✅')).not.toBeInTheDocument();
    });

    it('stays uncolored by field value or on totals only without a formatter', () => {
      const none = decorationOf({ backgroundColor: { ...bySum, formatType: 'fieldValue' }, color: { ...bySum, applyTo: 'totals_only' } }, [], avg);
      expect(none.cellStyle).toBeUndefined();
    });
  });

  it("takes a formatter cell missing from the record as blank, not as 0", () => {
    const colorBy = (conditionType: string) => ({ ...byProfit, formatType: 'rules', rules: { colorRules: [{ firstCondition: { conditionType, value: '0' }, value: '#ff0000' }] } });
    const { cellStyle } = decorationOf({ backgroundColor: colorBy('is'), color: colorBy('blank') });
    expect(cellStyle?.(undefined, {})).toEqual({ color: '#ff0000' });
    expect(cellStyle?.('1', { hidden: '0' })).toEqual({ backgroundColor: '#ff0000' });
  });

  it('takes a field value as the color', () => {
    const byValue = { ...byProfit, formatType: 'fieldValue', summarization: 'first' };
    const { cellStyle } = decorationOf({ backgroundColor: byValue, color: byValue });
    expect(cellStyle?.('1', { hidden: '#ff0000' })).toEqual({ backgroundColor: '#ff0000', color: '#ff0000' });
    expect(cellStyle?.('1', { hidden: null })).toEqual({});
  });

  it('takes the cell itself as the color when it shows the field', () => {
    const byOwnValue = { ...byProfit, baseOnField: baseOn('total_revenue'), formatType: 'fieldValue', summarization: 'first' };
    const grouped = { ...column, function: { ...column.function, class_name: 'group' } };
    const { cellStyle } = decorationOf({ backgroundColor: byOwnValue }, [], grouped);
    expect(cellStyle?.('#ff0000', {})).toEqual({ backgroundColor: '#ff0000' });
  });

  it("colors a group by column's text by its count when the server returned it, whatever was stored", () => {
    const typed = { ...field('total_revenue'), field_type: 'string' };
    const grouped = { ...column, function: { class_name: 'group', field: typed } };
    const own = { ...byProfit, baseOnField: { ...baseOn('total_revenue'), fieldType: 'string' } };
    for (const summarization of ['count', 'group']) {
      const { cellStyle } = decorationOf({ backgroundColor: { ...own, summarization } }, undefined, grouped);
      expect(cellStyle?.('Asia', { hidden: '0' })).toEqual({ backgroundColor: 'rgb(0, 0, 0)' });
    }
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

  describe('on the total', () => {
    const shown = { ...header('own'), total: '1.0E2' };
    const totalOf = (formatting: JsonObject, total: TotalCase = {}, returned?: readonly string[]) => decorationOf(formatting, returned, column, { shown, hiddenTotal: '5', ...total });
    const byRule = (key: string, value: string) => ({ ...byProfit, formatType: 'rules', rules: { [key]: [{ firstCondition: { conditionType: 'is', value: '5' }, value }] } });

    it('colors the total and leaves the values alone for totals only', () => {
      const { totalStyle, cellStyle } = totalOf({ backgroundColor: { ...byProfit, applyTo: 'totals_only' } });
      expect(totalStyle).toEqual({ backgroundColor: 'rgb(128, 128, 128)' });
      expect(cellStyle).toBeUndefined();
    });

    it('colors both for values and totals, and the values alone for values only', () => {
      const both = totalOf({ color: { ...byProfit, applyTo: 'value_and_total' } });
      expect(both.totalStyle).toEqual({ color: 'rgb(128, 128, 128)' });
      expect(both.cellStyle?.('1', { hidden: '10' })).toEqual({ color: 'rgb(255, 255, 255)' });
      const values = totalOf({ color: byProfit, icon: byRule('iconRules', '✅') });
      expect([values.totalStyle, values.totalIcon]).toEqual([undefined, undefined]);
    });

    it("reads the column's own total when the formatting needs no formatter column", () => {
      const own = { ...byProfit, baseOnField: baseOn('total_revenue'), applyTo: 'totals_only' };
      expect(totalOf({ backgroundColor: own }, { hiddenTotal: '0' }).totalStyle).toEqual({ backgroundColor: 'rgb(255, 255, 255)' });
      expect(totalOf({ backgroundColor: own }, {}, []).totalStyle).toEqual({ backgroundColor: 'rgb(255, 255, 255)' });
    });

    it('takes a field value as the color of the total', () => {
      const byValue = { ...byProfit, formatType: 'fieldValue', summarization: 'first', applyTo: 'totals_only' };
      expect(totalOf({ color: byValue }, { hiddenTotal: '#ff0000' }).totalStyle).toEqual({ color: '#ff0000' });
    });

    describe('without a value', () => {
      const totalsOnly = { ...byProfit, applyTo: 'totals_only' };
      const scaled = (formattingType: string) => ({ ...totalsOnly, scale: { ...scale, default: { formattingType, specificColor: '#00ff00' } } });
      const rule = (firstCondition: JsonObject) => ({ ...totalsOnly, formatType: 'rules', rules: { colorRules: [{ firstCondition, value: '#ff0000' }], iconRules: [{ firstCondition, value: '✅' }] } });
      const blank = rule({ conditionType: 'blank' });
      const iconByValue = { ...totalsOnly, formatType: 'fieldValue', summarization: 'first' };

      it('gives a column the server sent no total for no color and no icon', () => {
        const { totalStyle, totalIcon } = totalOf({ backgroundColor: scaled('as_zero'), color: blank, icon: blank }, { hiddenTotal: undefined });
        expect([totalStyle, totalIcon]).toEqual([undefined, undefined]);
      });

      // The server writes a null total as the text "null".
      it('formats a null total as an empty cell: by a Blank rule or as the scale says', () => {
        const { totalStyle, totalIcon } = totalOf({ backgroundColor: scaled('as_zero'), color: blank, icon: blank }, { hiddenTotal: 'null' });
        expect(totalStyle).toEqual({ backgroundColor: 'rgb(0, 0, 0)', color: '#ff0000' });
        expect(totalIcon).toMatchObject({ icon: '✅' });
        expect(totalOf({ color: scaled('specific_color') }, { hiddenTotal: 'null' }).totalStyle).toEqual({ color: '#00ff00' });
        expect(totalOf({ color: scaled('none') }, { hiddenTotal: 'null' }).totalStyle).toBeUndefined();
      });

      it('takes a null total neither for 0 nor for a field value', () => {
        const zero = rule({ conditionType: 'is', value: '0' });
        const { totalStyle, totalIcon } = totalOf({ color: zero, icon: iconByValue }, { hiddenTotal: 'null' });
        expect([totalStyle, totalIcon]).toEqual([undefined, undefined]);
      });
    });

    it("puts the condition's color over the field formatting's, and keeps the rest of it", () => {
      const fieldFormatting = { applyTotals: true, backgroundColor: '#fff', style: { color: '#111' }, align: 'right' };
      const { totalStyle } = totalOf({ backgroundColor: { ...byRule('colorRules', '#ff0000'), applyTo: 'totals_only' } }, { fieldFormatting });
      expect(totalStyle).toEqual({ backgroundColor: '#ff0000', color: '#111', textAlign: 'right' });
    });

    it('never changes the label under the row group', () => {
      const formatting = { backgroundColor: { ...byProfit, applyTo: 'value_and_total' }, icon: { ...byRule('iconRules', '✅'), applyTo: 'value_and_total' } };
      const { totalStyle, totalIcon, cellStyle } = totalOf(formatting, { shown: { ...shown, isGroupBy: true } });
      expect([totalStyle, totalIcon]).toEqual([undefined, undefined]);
      expect(cellStyle?.('1', { hidden: '10' })).toEqual({ backgroundColor: 'rgb(255, 255, 255)' });
    });

    it('shows an icon where the formatting puts it, and no data bar', () => {
      const icon = { ...byRule('iconRules', '✅'), layout: 'right', align: 'top', applyTo: 'totals_only' };
      const decoration = totalOf({ icon, dataBar: { enabled: true } });
      expect(decoration.totalIcon).toEqual({ icon: '✅', layout: 'right', align: 'top' });
      const { container } = render(<div>{decoration.render?.('1', 'one', { hidden: '5' })}</div>);
      expect(container).toHaveTextContent('one');
      expect(container).not.toHaveTextContent('✅');
    });
  });

  it("draws data bars from the column's own value", () => {
    const { render: renderCell } = decorationOf({ dataBar: { enabled: true } });
    const { container } = render(<div>{renderCell?.('40', '40', { hidden: '5' })}</div>);
    expect(container.querySelector('.table-cell__bar-part')).toHaveStyle({ width: '40%' });
  });
});
