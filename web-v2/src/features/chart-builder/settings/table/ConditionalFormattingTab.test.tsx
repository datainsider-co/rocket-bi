import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChartType } from '@/core/chart-builder/chartType';
import type { VizChanges } from '@/core/chart-builder/vizChanges';
import type { VizOptions } from '@/core/query/vizOptions';
import type { FieldNode, TableNode } from '../../field-tree/fieldTree.utils';
import { ConditionalFormattingTab } from './ConditionalFormattingTab';
import { columnChoicesOf } from './formattingTabs.utils';

const field = (name: string, type: string, table = 'sales') => ({ class_name: 'table_field', db_name: 'sample_v2', tbl_name: table, field_name: name, field_type: type });
const node = (name: string, type: string, table = 'sales'): FieldNode => ({
  kind: 'field',
  key: `${table}:${name}`,
  title: name,
  type,
  role: 'column',
  dropped: { field: field(name, type, table), columnName: name, tableName: table }
});
const tables: TableNode[] = [
  { key: 'budget', title: 'budget', items: [node('target', 'double', 'budget')] },
  { key: 'sales', title: 'sales', items: [node('region', 'string'), node('total_profit', 'double'), node('total_revenue', 'double')] }
];

function renderTab({ grouped = true, chartType = ChartType.Table as string, viz = {}, shown = tables } = {}) {
  const columns = columnChoicesOf([
    { name: 'region', function: { class_name: grouped ? 'group' : 'select', field: field('region', 'string') } },
    { name: 'total_revenue', function: { class_name: grouped ? 'sum' : 'select', field: field('total_revenue', 'double') } }
  ]);
  const onChange = vi.fn<(changes: VizChanges) => void>();
  render(<ConditionalFormattingTab viz={viz as VizOptions} onChange={onChange} columns={columns} chartType={chartType} tables={shown} grouped={grouped} />);
  return onChange;
}

const toggle = (name: string) => screen.getByRole('switch', { name });
const select = async (label: RegExp, option: string) => {
  await userEvent.click(screen.getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByTitle(option));
};

describe('ConditionalFormattingTab', () => {
  it('opens the dialog before it turns a text column on, and changes nothing on Cancel', async () => {
    const onChange = renderTab();
    expect(screen.queryByRole('switch', { name: 'Data bars' })).not.toBeInTheDocument();
    await userEvent.click(toggle('Font color'));
    expect(toggle('Font color')).not.toBeChecked();
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(toggle('Font color')).not.toBeChecked();
  });

  it('saves a text column colored by a field value', async () => {
    const onChange = renderTab();
    await userEvent.click(toggle('Background color'));
    await select(/^Format by/, 'Field value');
    expect(screen.queryByRole('combobox', { name: /^Summarization/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      'conditionalFormatting.region.backgroundColor': expect.objectContaining({ enabled: true, formatType: 'fieldValue', baseOnField: field('region', 'string') }),
      'conditionalFormatting.region.label': 'region'
    });
  });

  it('turns a number column on at once, then bases it on another field and summarization', async () => {
    const byItself = { enabled: true, formatType: 'scale', baseOnField: field('total_revenue', 'double'), summarization: 'sum' };
    const onChange = renderTab({ viz: { conditionalFormatting: { totalRevenue: { color: byItself } } } });
    await select(/^Select field/, 'total_revenue');
    await userEvent.click(toggle('Background color'));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ 'conditionalFormatting.totalRevenue.backgroundColor': expect.objectContaining({ enabled: true }) }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Advanced controls' }));
    await select(/^Based on field/, 'sales.total_profit');
    await select(/^Summarization/, 'Maximum');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ 'conditionalFormatting.totalRevenue.color': { ...byItself, baseOnField: field('total_profit', 'double'), summarization: 'max' } })
    );
  });

  it('opens the dialog, and turns nothing on, for a formatting on a field that is gone', async () => {
    const off = { enabled: false, formatType: 'scale', baseOnField: field('gone', 'double'), summarization: 'sum' };
    const viz = { conditionalFormatting: { totalRevenue: { color: off, icon: { ...off, formatType: 'rules', baseOnField: field('total_profit', 'double') }, dataBar: { enabled: false } } } };
    const onChange = renderTab({ viz });
    await select(/^Select field/, 'total_revenue');
    await userEvent.click(toggle('Font color'));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent("The chart can't read this field. Pick another one.");
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(toggle('Font color')).not.toBeChecked();

    await userEvent.click(toggle('Icons'));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ 'conditionalFormatting.totalRevenue.icon.enabled': true }));
    await userEvent.click(toggle('Data bars'));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ 'conditionalFormatting.totalRevenue.dataBar.enabled': true }));
  });

  it("offers a flatten table the fields of its columns' tables only, and no summarization where it lists rows", async () => {
    renderTab({ grouped: false });
    await userEvent.click(toggle('Icons'));
    expect(screen.queryByRole('combobox', { name: /^Summarization/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('combobox', { name: /^Based on field/ }));
    expect(await screen.findByTitle('sales.region')).toBeInTheDocument();
    expect(screen.queryByTitle('budget.target')).not.toBeInTheDocument();
  });

  it('finds a field by typing, under its table', async () => {
    renderTab({ chartType: ChartType.PivotTable });
    await userEvent.click(toggle('Icons'));
    await userEvent.type(screen.getByRole('combobox', { name: /^Based on field/ }), 'REVENUE');
    expect(await screen.findByTitle('sales.total_revenue')).toBeInTheDocument();
    expect(screen.getByTitle('sales')).toBeInTheDocument();
    expect(screen.queryByTitle('budget.target')).not.toBeInTheDocument();
  });

  it('says why a formatting on a table the chart does not use shows nothing, and saves it on another field only', async () => {
    const byBudget = { enabled: true, formatType: 'scale', baseOnField: field('target', 'double', 'budget'), summarization: 'sum' };
    renderTab({ viz: { conditionalFormatting: { region: { color: byBudget } } } });
    await userEvent.click(screen.getByRole('button', { name: 'Advanced controls' }));
    expect(screen.getByRole('alert')).toHaveTextContent("The chart can't read this field. Pick another one.");
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await select(/^Based on field/, 'sales.total_profit');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('keeps a formatting on a field of its database while the field tree shows another one', async () => {
    const byProfit = { enabled: true, formatType: 'scale', baseOnField: field('total_profit', 'double'), summarization: 'max' };
    const other = node('n', 'double', 'x');
    const shown: TableNode[] = [{ key: 'x', title: 'x', items: [{ ...other, dropped: { ...other.dropped, field: { ...other.dropped.field, db_name: 'other_db' } } }] }];
    const onChange = renderTab({ viz: { conditionalFormatting: { region: { color: byProfit } } }, shown });
    await userEvent.click(screen.getByRole('button', { name: 'Advanced controls' }));
    expect(screen.getByTitle('sales.total_profit')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ 'conditionalFormatting.region.color': byProfit }));
  });

  it('offers a pivot table every table', async () => {
    renderTab({ chartType: ChartType.PivotTable });
    await userEvent.click(toggle('Icons'));
    await userEvent.click(screen.getByRole('combobox', { name: /^Based on field/ }));
    expect(await screen.findByTitle('budget.target')).toBeInTheDocument();
  });

  it.each(['Background color', 'Icons'])('offers Apply to for %s on a pivot table only, the one with a total row', async label => {
    const onChange = renderTab({ chartType: ChartType.PivotTable });
    await userEvent.click(toggle(label));
    await select(/^Apply to/, 'Totals only');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const [changes] = onChange.mock.lastCall ?? [];
    expect(Object.values(changes ?? {})[0]).toMatchObject({ applyTo: 'totals_only' });
  });

  it.each(['Background color', 'Icons'])('has no Apply to for %s on other tables', async label => {
    renderTab({ chartType: ChartType.CollapseTable });
    await userEvent.click(toggle(label));
    expect(screen.getByRole('combobox', { name: /^Format by/ })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /^Apply to/ })).not.toBeInTheDocument();
  });

  it('saves a formatting kept for totals only on the values, where there is no total row to pick', async () => {
    const color = { enabled: true, formatType: 'scale', applyTo: 'totals_only', baseOnField: field('total_profit', 'double'), summarization: 'max' };
    const viz = { conditionalFormatting: { region: { color } } };
    const onChange = renderTab({ viz });
    await userEvent.click(screen.getByRole('button', { name: 'Advanced controls' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ 'conditionalFormatting.region.color': { ...color, applyTo: 'values_only' } }));
  });

  it('gives icons by field value no style and no rules', async () => {
    renderTab();
    await userEvent.click(toggle('Icons'));
    expect(screen.getByText('Style')).toBeInTheDocument();
    await select(/^Format by/, 'Field value');
    expect(screen.queryByText('Style')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });
});
