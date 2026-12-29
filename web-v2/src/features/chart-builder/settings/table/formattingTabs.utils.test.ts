import { describe, expect, it } from 'vitest';
import { ChartType } from '@/core/chart-builder/chartType';
import type { VizOptions } from '@/core/query/vizOptions';
import type { FieldNode, TableNode } from '../../field-tree/fieldTree.utils';
import {
  baseFieldChoices,
  baseFieldGroups,
  columnChoicesOf,
  defaultColorFormatting,
  defaultIconFormatting,
  defaultSummarization,
  fieldApplyChanges,
  fieldFormattingRevert,
  formattingOf,
  formattingSave,
  formattingToggle,
  iconStyleRules,
  initialFormatting,
  invalidBounds,
  invalidRules,
  isUsableBase,
  newRule,
  offeredFields,
  formattingChoicesOf,
  pivotFormattingColumnsOf,
  savedFormatting,
  shownColumnsOf,
  summarizationOptions,
  summarizationSetting,
  withBaseField,
  withFormatType,
  withValue,
  type FormattingBase
} from './formattingTabs.utils';

const revenueField = { class_name: 'table_field', db_name: 'sample_v2', tbl_name: 'sales', field_name: 'total_revenue', field_type: 'double' };
const columns = [
  { name: 'region', function: { class_name: 'select', field: { field_name: 'region', field_type: 'string' } } },
  { name: 'total_revenue', function: { class_name: 'select', field: revenueField } },
  { name: 'Count of orders', function: { class_name: 'count', field: { field_name: 'order_id', field_type: 'string' } } },
  'bad'
];
const [region, revenue, orders] = columnChoicesOf(columns);
const viz = (options: object) => options as VizOptions;

describe('columnChoicesOf', () => {
  it('keys columns like v1 and tells numbers apart', () => {
    expect(columnChoicesOf(columns).map(({ label, value, functionClass, numeric }) => ({ label, value, functionClass, numeric }))).toEqual([
      { label: 'region', value: 'region', functionClass: 'select', numeric: false },
      { label: 'total_revenue', value: 'totalRevenue', functionClass: 'select', numeric: true },
      { label: 'Count of orders', value: 'countOfOrders', functionClass: 'count', numeric: true }
    ]);
  });
});

describe('pivotFormattingColumnsOf', () => {
  const column = (name: string, className = 'group') => ({ name, function: { class_name: className } });
  const [byRegion, byCountry, byChannel, sum] = [column('region'), column('country'), column('channel'), column('revenue', 'sum')];

  it('formats the first row group and the values, conditionally too without columns across', () => {
    expect(pivotFormattingColumnsOf({ rows: [byRegion, byCountry], values: [sum] })).toEqual({ field: [byRegion, sum], conditional: [byRegion, sum] });
  });

  it('formats only the values conditionally under columns across', () => {
    expect(pivotFormattingColumnsOf({ rows: [byRegion], columns: [byChannel], values: [sum] })).toEqual({ field: [byRegion, sum], conditional: [sum] });
    expect(pivotFormattingColumnsOf({})).toEqual({ field: [], conditional: [] });
  });
});

describe('formattingChoicesOf', () => {
  const column = (name: string, className = 'group') => ({ name, function: { class_name: className } });

  it("lists a pivot table's columns apart for each tab", () => {
    const choices = formattingChoicesOf(ChartType.PivotTable, { rows: [column('region')], columns: [column('channel')], values: [column('revenue', 'sum')] });
    expect(choices.field.map(choice => choice.name)).toEqual(['region', 'revenue']);
    expect(choices.conditional.map(choice => choice.name)).toEqual(['revenue']);
  });

  it('lists the columns a collapse or flatten table shows in both tabs', () => {
    const setting = { columns: [column('region'), column('country'), column('revenue', 'sum')] };
    expect(formattingChoicesOf(ChartType.CollapseTable, setting).field.map(choice => choice.name)).toEqual(['region', 'revenue']);
    const flat = formattingChoicesOf(ChartType.Table, setting);
    expect(flat.conditional.map(choice => choice.name)).toEqual(['region', 'country', 'revenue']);
    expect(formattingChoicesOf(ChartType.Table, {}).field).toEqual([]);
  });
});

describe('shownColumnsOf', () => {
  const column = (name: string, className: string) => ({ name, function: { class_name: className } });
  const grouped = [column('region', 'group'), column('country', 'group'), column('revenue', 'sum'), column('units', 'count')];

  it("gives a grouping collapse table's first group by column and its aggregations", () => {
    expect(shownColumnsOf(true, grouped)).toEqual([grouped[0], grouped[2], grouped[3]]);
  });

  it('gives every column of a flatten table, or of a collapse table that lists rows', () => {
    expect(shownColumnsOf(false, grouped)).toEqual(grouped);
    const listed = [column('region', 'select'), column('revenue', 'select')];
    expect(shownColumnsOf(true, listed)).toEqual(listed);
    expect(shownColumnsOf(true, [])).toEqual([]);
  });
});

describe('field formatting', () => {
  it('saves the colors and alignment shown when applying', () => {
    expect(fieldApplyChanges(viz({ fieldFormatting: { totalRevenue: { align: 'right' } } }), 'totalRevenue', 'applyValues', true)).toEqual({
      'fieldFormatting.totalRevenue.applyValues': true,
      'fieldFormatting.totalRevenue.backgroundColor': '#fff',
      'fieldFormatting.totalRevenue.style.color': 'var(--text-color)',
      'fieldFormatting.totalRevenue.align': 'right'
    });
  });

  it('applies to the total alone', () => {
    expect(fieldApplyChanges(viz({}), 'region', 'applyTotals', true)).toEqual({
      'fieldFormatting.region.applyTotals': true,
      'fieldFormatting.region.backgroundColor': '#fff',
      'fieldFormatting.region.style.color': 'var(--text-color)',
      'fieldFormatting.region.align': 'left'
    });
  });

  it('reverts and lets the column follow the number format of the table', () => {
    const changes = fieldFormattingRevert('totalRevenue');
    expect(changes).toMatchObject({ 'fieldFormatting.totalRevenue.applyValues': false, 'fieldFormatting.totalRevenue.align': 'left' });
    expect(changes).toHaveProperty(['fieldFormatting.totalRevenue.displayUnit'], undefined);
    expect(changes).toHaveProperty(['fieldFormatting.totalRevenue.precision'], undefined);
  });
});

describe('formattingToggle', () => {
  it('starts a formatting from its defaults, on the column itself', () => {
    expect(formattingToggle(viz({}), revenue!, 'backgroundColor', true)).toEqual({
      'conditionalFormatting.totalRevenue.backgroundColor': defaultColorFormatting(revenue!),
      'conditionalFormatting.totalRevenue.label': 'total_revenue'
    });
    expect(defaultColorFormatting(revenue!)).toMatchObject({ formatType: 'scale', summarization: 'select', baseOnField: revenueField });
  });

  it('turns a stored formatting on or off, keeping its settings', () => {
    const stored = viz({ conditionalFormatting: { totalRevenue: { dataBar: { enabled: false, direction: 'right' } } } });
    expect(formattingToggle(stored, revenue!, 'dataBar', true)).toEqual({
      'conditionalFormatting.totalRevenue.dataBar.enabled': true,
      'conditionalFormatting.totalRevenue.label': 'total_revenue'
    });
    expect(formattingToggle(stored, revenue!, 'dataBar', false)).toMatchObject({ 'conditionalFormatting.totalRevenue.dataBar.enabled': false });
    expect(formattingOf(stored, 'totalRevenue', 'dataBar')).toEqual({ enabled: false, direction: 'right' });
    expect(formattingOf(stored, 'region', 'dataBar')).toBeUndefined();
  });

  it('keys by the column name', () => {
    expect(Object.keys(formattingToggle(viz({}), orders!, 'icon', true))).toEqual(['conditionalFormatting.countOfOrders.icon', 'conditionalFormatting.countOfOrders.label']);
    expect(region?.numeric).toBe(false);
  });
});

describe('formattingSave', () => {
  it('saves the whole formatting, on', () => {
    expect(formattingSave(revenue!, 'color', { enabled: false, formatType: 'rules' })).toEqual({
      'conditionalFormatting.totalRevenue.color': { enabled: true, formatType: 'rules' },
      'conditionalFormatting.totalRevenue.label': 'total_revenue'
    });
  });
});

describe('icons', () => {
  it('splits the range in equal percent bands', () => {
    const rules = iconStyleRules('style_3');
    expect(rules.map(rule => rule['value'])).toEqual(['⚫', '🔴', '🟡', '🟢']);
    expect(rules[1]).toMatchObject({ firstCondition: { conditionType: 'greater_than_or_equal', value: '25' }, secondCondition: { conditionType: 'less_than', value: '50' } });
    expect(rules[3]).toMatchObject({ secondCondition: { conditionType: 'less_than_or_equal', value: '100' } });
  });

  it('falls back to the default style', () => {
    expect(iconStyleRules('x').map(rule => rule['value'])).toEqual(['🔴', '🔶', '🟢']);
    expect(defaultIconFormatting(revenue!)).toMatchObject({ layout: 'left', align: 'center', style: 'default' });
  });
});

describe('validation', () => {
  it('flags rules without numbers or with percents out of range', () => {
    const ok = newRule('a', '#f00');
    expect(invalidRules([ok])).toEqual([]);
    expect(invalidRules([{ ...ok, firstCondition: { conditionType: 'greater_than', value: 'x' } }, { firstCondition: { conditionType: 'blank' } }])).toEqual([0]);
    expect(invalidRules([{ firstCondition: { conditionType: 'is', value: '120', valueType: 'percentage' } }])).toEqual([0]);
    expect(invalidRules([{ firstCondition: { conditionType: 'is', value: '5' } }])).toEqual([]);
  });

  it('flags custom bounds that are not numbers', () => {
    expect(invalidBounds({ min: { type: 'custom', value: 'x' }, max: { type: 'default' } }, ['min', 'max'])).toEqual(['min']);
  });
});

describe('withValue', () => {
  it('changes a copy', () => {
    const config = { scale: { min: { type: 'default' } } };
    expect(withValue(config, 'scale.min.type', 'custom')).toEqual({ scale: { min: { type: 'custom' } } });
    expect(config.scale.min.type).toBe('default');
  });
});

describe('formatting by another field', () => {
  const stored = (table: string, name: string, type: string, className = 'table_field') => ({ class_name: className, db_name: 'sample_v2', tbl_name: table, field_name: name, field_type: type });
  const node = (table: string, name: string, type: string, role: FieldNode['role'] = 'column'): FieldNode => ({
    kind: 'field',
    key: `${table}:${name}`,
    title: name,
    type,
    role,
    dropped: { field: stored(table, name, type, role === 'measure' ? 'expression_field' : 'table_field'), columnName: name, tableName: table }
  });
  const tables: TableNode[] = [
    { key: 'budget', title: 'Budget', items: [node('budget', 'target', 'int32')] },
    {
      key: 'sales',
      title: 'Sales',
      items: [
        node('sales', 'country', 'string'),
        { kind: 'nested', key: 'nested', title: 'address', fields: [node('sales', '`address.zip`', 'string')] },
        node('sales', 'total_profit', 'double'),
        node('sales', 'created', 'datetime'),
        node('sales', 'margin', 'double', 'measure')
      ]
    }
  ];
  const labels = (...args: Parameters<typeof baseFieldChoices>) => baseFieldChoices(...args).map(choice => choice.label);
  const profit = stored('sales', 'total_profit', 'double');
  const country = stored('sales', 'country', 'string');

  describe('baseFieldChoices', () => {
    it('lists every field for rules, and for a scale of a grouped table', () => {
      const all = ['Budget.target', 'Sales.country', 'Sales.address.`address.zip`', 'Sales.total_profit', 'Sales.created', 'Sales.margin'];
      expect(labels(tables, 'rules', true)).toEqual(all);
      expect(labels(tables, 'scale', true)).toEqual(all);
    });

    it('lists only numbers for a scale of a table that lists rows, which can read no measure', () => {
      expect(labels(tables, 'scale', false)).toEqual(['Budget.target', 'Sales.total_profit']);
      expect(labels(tables, 'rules', false)).not.toContain('Sales.margin');
    });

    it.each([true, false])('lists only texts for field value (grouped: %s)', grouped => {
      expect(labels(tables, 'fieldValue', grouped)).toEqual(['Sales.country', 'Sales.address.`address.zip`']);
    });

    it.each([true, false])("keeps to the tables of the chart's columns when given them (grouped: %s)", grouped => {
      expect(labels(tables, 'scale', grouped, [revenue!])).toContain('Sales.total_profit');
      expect(labels(tables, 'scale', grouped, [revenue!])).not.toContain('Budget.target');
      expect(labels(tables, 'scale', grouped, [])).toEqual([]);
    });

    it('gives the field as the server reads it, keyed by its table', () => {
      expect(baseFieldChoices(tables, 'scale', false)[1]).toEqual({ label: 'Sales.total_profit', value: 'sample_v2.sales.total_profit', table: 'Sales', field: profit });
    });
  });

  it('offers the summarizations of the field, the default first, and none where rows are listed', () => {
    expect(summarizationOptions('scale', profit, true).map(option => option.label)).toEqual(['Sum', 'Average', 'Minimum', 'Maximum', 'Count all', 'Count distinct']);
    expect(summarizationOptions('rules', country, true).map(option => option.value)).toEqual(['count', 'count_distinct']);
    expect(summarizationOptions('fieldValue', country, true).map(option => option.label)).toEqual(['First', 'Last']);
    expect(summarizationOptions('scale', profit, false)).toEqual([]);
    expect([defaultSummarization('scale', profit, true), defaultSummarization('rules', country, true), defaultSummarization('fieldValue', country, true)]).toEqual(['sum', 'count', 'first']);
    expect(defaultSummarization('rules', country, false)).toBe('select');
  });

  const [text] = columnChoicesOf([{ name: 'country', function: { class_name: 'group', field: country } }]);
  const base = (grouped: boolean, column = text!): FormattingBase => ({ column, grouped, tables });

  describe('initialFormatting', () => {
    it("starts a number column on its own values, and another column on a number of its table", () => {
      expect(initialFormatting('color', base(true, revenue))).toEqual(defaultColorFormatting(revenue!));
      expect(initialFormatting('color', base(true))).toMatchObject({ formatType: 'scale', baseOnField: profit, summarization: 'sum' });
      expect(initialFormatting('icon', base(false))).toMatchObject({ formatType: 'rules', baseOnField: profit, summarization: 'select' });
    });

    it('stays on the column itself when there is no field to pick', () => {
      expect(initialFormatting('color', { ...base(true), tables: [] })).toMatchObject({ baseOnField: country });
    });
  });

  it("resets the summarization with the field, v1's way", () => {
    expect(withBaseField({ formatType: 'rules', baseOnField: profit, summarization: 'max' }, country, true)).toEqual({ formatType: 'rules', baseOnField: country, summarization: 'count' });
  });

  describe('withFormatType', () => {
    it('keeps a field and a summarization the format can use', () => {
      const config = { formatType: 'scale', baseOnField: profit, summarization: 'max' };
      expect(withFormatType(config, 'rules', base(true))).toEqual({ ...config, formatType: 'rules' });
    });

    it('moves a field value off a number, which v1 kept, to the first text', () => {
      const config = { formatType: 'scale', baseOnField: profit, summarization: 'sum' };
      expect(withFormatType(config, 'fieldValue', base(true))).toEqual({ formatType: 'fieldValue', baseOnField: country, summarization: 'first' });
    });

    it('has no field left when none fits', () => {
      const changed = withFormatType({ formatType: 'scale', baseOnField: profit }, 'fieldValue', { ...base(true, revenue), tables: [] });
      expect(isUsableBase(changed, base(true))).toBe(false);
    });
  });

  it('tells whether the query can read the field of a formatting', () => {
    expect(isUsableBase({ formatType: 'scale', baseOnField: profit }, base(false))).toBe(true);
    expect(isUsableBase({ formatType: 'fieldValue', baseOnField: profit }, base(true))).toBe(false);
    expect(isUsableBase({ formatType: 'fieldValue', baseOnField: country }, base(true))).toBe(true);
    expect(isUsableBase({ formatType: 'scale' }, base(true))).toBe(false);
  });

  describe('on a field of a table the chart does not use, as v1 let one pick', () => {
    const flat: FormattingBase = { ...base(true), usedBy: [text!] };
    const byBudget = { formatType: 'scale', baseOnField: stored('budget', 'target', 'int32'), summarization: 'max' };

    it('is not usable, whichever tables the field tree shows', () => {
      expect(isUsableBase(byBudget, flat)).toBe(false);
      expect(isUsableBase(byBudget, { ...flat, tables: [] })).toBe(false);
    });

    it('moves to a field of the chart with another format', () => {
      expect(withFormatType(byBudget, 'rules', flat)).toEqual({ formatType: 'rules', baseOnField: profit, summarization: 'sum' });
    });
  });

  it("takes the column's own field though no table lists it", () => {
    const ownScale = { formatType: 'scale', baseOnField: revenueField };
    expect(isUsableBase(ownScale, { ...base(true, revenue), tables: [] })).toBe(true);
  });

  it('refuses a field that its own database no longer has', () => {
    const removed = { formatType: 'scale', baseOnField: stored('sales', 'dropped', 'double') };
    expect(isUsableBase(removed, base(true))).toBe(false);
    expect(isUsableBase(removed, { ...base(true), usedBy: [text!] })).toBe(false);
  });

  describe('while the field tree shows another database', () => {
    const elsewhere = { class_name: 'table_field', db_name: 'other_db', tbl_name: 'x', field_name: 'n', field_type: 'double' };
    const label = { ...elsewhere, field_name: 's', field_type: 'string' };
    const others: TableNode[] = [
      {
        key: 'x',
        title: 'X',
        items: [elsewhere, label].map(field => ({ ...node('x', field.field_name, field.field_type), dropped: { field, columnName: field.field_name, tableName: 'x' } }))
      }
    ];
    const pivot: FormattingBase = { ...base(true), tables: others };
    const flat: FormattingBase = { ...pivot, usedBy: [text!] };
    const byProfit = { formatType: 'scale', baseOnField: profit, summarization: 'max' };
    const byCountry = { formatType: 'fieldValue', baseOnField: stored('sales', 'city', 'string'), summarization: 'last' };

    it.each([
      ['pivot', pivot],
      ['flatten', flat]
    ])('keeps the field of a %s table', (_name, current) => {
      expect(isUsableBase(byProfit, current)).toBe(true);
      expect(isUsableBase(byCountry, current)).toBe(true);
      expect(withFormatType(byProfit, 'rules', current)).toEqual({ ...byProfit, formatType: 'rules' });
      expect(withFormatType(byCountry, 'rules', current)).toEqual({ ...byCountry, formatType: 'rules', summarization: 'count' });
    });

    it('still asks for the type the format needs', () => {
      expect(isUsableBase({ ...byProfit, formatType: 'fieldValue' }, pivot)).toBe(false);
      expect(isUsableBase({ ...byCountry, formatType: 'scale' }, { ...flat, grouped: false })).toBe(false);
      expect(isUsableBase({ ...byProfit }, { ...flat, grouped: false })).toBe(true);
    });

    it("moves to the column's own field, never to one of the other database", () => {
      expect(withFormatType(byProfit, 'fieldValue', pivot)).toMatchObject({ baseOnField: country, summarization: 'first' });
      expect(withFormatType(byProfit, 'fieldValue', { ...pivot, column: revenue! })['baseOnField']).toBeUndefined();
      expect(initialFormatting('color', pivot)).toMatchObject({ baseOnField: country });
    });

    it('still refuses a table a flatten table does not use', () => {
      expect(isUsableBase({ formatType: 'scale', baseOnField: elsewhere }, flat)).toBe(false);
      expect(isUsableBase({ formatType: 'scale', baseOnField: elsewhere }, pivot)).toBe(true);
    });

    it('lists the field first, by its table and name', () => {
      expect(offeredFields(byProfit, flat)).toEqual([{ label: 'sales.total_profit', value: 'sample_v2.sales.total_profit', table: 'sales', field: profit }]);
      expect(offeredFields(byProfit, pivot).map(choice => choice.label)).toEqual(['sales.total_profit', 'X.n', 'X.s']);
      expect(offeredFields(byProfit, base(true))).toEqual(baseFieldChoices(tables, 'scale', true));
      expect(offeredFields({ formatType: 'scale' }, flat)).toEqual([]);
    });
  });

  describe('summarizationSetting', () => {
    const own = (formatType: string, summarization: string) => ({ formatType, baseOnField: country, summarization });

    it('lets a group by column on its own text pick how it is counted', () => {
      expect(summarizationSetting(own('scale', 'count_distinct'), base(true))).toMatchObject({ value: 'count_distinct', options: [{ value: 'count' }, { value: 'count_distinct' }] });
      expect(summarizationSetting(own('rules', 'group'), base(true))?.value).toBe('count');
    });

    it('is none where the cell itself is read: by field value, on a number, or in listed rows', () => {
      expect(summarizationSetting(own('fieldValue', 'first'), base(true))).toBeUndefined();
      const [units] = columnChoicesOf([{ name: 'units', function: { class_name: 'group', field: profit } }]);
      expect(summarizationSetting({ formatType: 'scale', baseOnField: profit, summarization: 'group' }, base(true, units))).toBeUndefined();
      const [listed] = columnChoicesOf([{ name: 'country', function: { class_name: 'select', field: country } }]);
      expect(summarizationSetting(own('rules', 'count'), base(false, listed))).toBeUndefined();
    });

    it("stays for an aggregated column on its own function, to pick another", () => {
      const [sum] = columnChoicesOf([{ name: 'profit', function: { class_name: 'sum', field: profit } }]);
      expect(summarizationSetting({ formatType: 'scale', baseOnField: profit, summarization: 'sum' }, base(true, sum))?.value).toBe('sum');
    });
  });

  it('groups the fields by table to pick from', () => {
    expect(baseFieldGroups(baseFieldChoices(tables, 'scale', false)).map(group => [group.label, group.options.map(option => option.label)])).toEqual([
      ['Budget', ['Budget.target']],
      ['Sales', ['Sales.total_profit']]
    ]);
  });

  it('saves the summarization that is shown, not one the query stopped to allow', () => {
    const stale = { formatType: 'scale', baseOnField: profit, summarization: 'select' };
    expect(savedFormatting(stale, base(true))).toEqual({ ...stale, summarization: 'sum' });
    expect(savedFormatting({ ...stale, summarization: 'count' }, base(false))).toEqual(stale);
    const own = { formatType: 'fieldValue', baseOnField: country, summarization: 'group' };
    expect(savedFormatting(own, base(true))).toEqual(own);
    expect(savedFormatting({ ...own, formatType: 'scale' }, base(true))).toEqual({ ...own, formatType: 'scale', summarization: 'count' });
  });
});
