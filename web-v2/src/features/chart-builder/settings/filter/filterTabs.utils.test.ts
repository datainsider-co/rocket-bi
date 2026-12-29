import { describe, expect, it } from 'vitest';
import { ChartType } from '@/core/chart-builder/chartType';
import type { VizOptions } from '@/core/query/vizOptions';
import {
  displayAsOf,
  filterControlKindOf,
  filterTitleRevert,
  isInnerFilter,
  slicerDateRangeChanges,
  slicerDateToggle,
  slicerMaxChanges,
  slicerMaxOf,
  slicerMinChanges,
  slicerMinOf,
  slicerStepChanges,
  tabColorKeys,
  tabControlRevert,
  tabControlSettingsOf,
  treeControlRevert
} from './filterTabs.utils';

describe('filterControlKindOf', () => {
  it.each([
    [ChartType.TabFilter, 'tab'],
    [ChartType.MultiChoice, 'tab'],
    [ChartType.DropDown, 'tab'],
    [ChartType.TabInnerFilter, 'tab'],
    [ChartType.SlicerFilter, 'slicer'],
    [ChartType.DateSelectFilter, 'date'],
    [ChartType.InputFilter, 'input'],
    [ChartType.SingleTreeFilter, 'tree'],
    [ChartType.Column, undefined]
  ])('%s → %s', (chartType, kind) => {
    expect(filterControlKindOf(chartType)).toBe(kind);
  });
});

describe('isInnerFilter', () => {
  it('tells inner filters apart', () => {
    expect(isInnerFilter(ChartType.DropDownInnerFilter)).toBe(true);
    expect(isInnerFilter(ChartType.TabInnerFilter)).toBe(true);
    expect(isInnerFilter(ChartType.DropDown)).toBe(false);
  });
});

describe('filterTitleRevert', () => {
  it('resets the title style in the secondary font', () => {
    expect(filterTitleRevert()).toEqual({
      'title.enabled': true,
      'title.style.fontFamily': 'var(--widget-secondary-font-family, Roboto)',
      'title.style.color': 'var(--text-color)',
      'title.style.fontSize': '20px'
    });
  });
});

describe('displayAsOf', () => {
  it('reads the display, a tab by default', () => {
    expect(displayAsOf({ displayAs: 'drop_down' } as VizOptions)).toBe('drop_down');
    expect(displayAsOf({})).toBe('normal');
  });
});

describe('tabControlSettingsOf', () => {
  it('gives a tab filter everything', () => {
    expect(tabControlSettingsOf(ChartType.TabFilter, 'normal')).toEqual({ direction: true, colors: true, search: true });
  });

  it('gives a dropdown nothing of the tab look', () => {
    expect(tabControlSettingsOf(ChartType.DropDown, 'drop_down')).toEqual({ direction: false, colors: false, search: false });
  });

  it('gives inner filters no direction', () => {
    expect(tabControlSettingsOf(ChartType.TabInnerFilter, 'normal')).toEqual({ direction: false, colors: true, search: true });
  });
});

describe('tabColorKeys', () => {
  it('uses the choice colors for radios and checkboxes', () => {
    expect(tabColorKeys('single_choice')).toEqual({ active: 'choiceActiveColor', deActive: 'choiceDeActiveColor' });
    expect(tabColorKeys('normal')).toEqual({ active: 'activeColor', deActive: 'deActiveColor' });
  });
});

describe('tabControlRevert / treeControlRevert', () => {
  it('resets the look and keeps the default value', () => {
    expect(tabControlRevert()).toMatchObject({ direction: 'row', 'search.enabled': true, 'search.placeholder': 'Search...' });
    expect(tabControlRevert()).not.toHaveProperty(['default.setting']);
  });

  it("resets the tree's colors", () => {
    expect(treeControlRevert()).toEqual({ activeColor: 'var(--tab-filter-background-active)', deActiveColor: '#9799AC' });
  });
});

describe('slicerMinOf / slicerMaxOf', () => {
  it('reads the stored ends', () => {
    const viz: VizOptions = { from: { equal: false, value: 5 }, to: { equal: false, value: 9 } };
    expect([slicerMinOf(viz), slicerMaxOf(viz)]).toEqual([5, 9]);
  });

  it('goes from 0 to a million when none is stored', () => {
    expect([slicerMinOf({}), slicerMaxOf({})]).toEqual([0, 1_000_000]);
  });
});

describe('slicerStepChanges', () => {
  it.each([
    [0.5, 0.5],
    [0, 1],
    [-5, 1]
  ])('a step of %s is stored as %s', (step, stored) => {
    expect(slicerStepChanges(step)).toEqual({ step: stored });
  });
});

describe('slicerMinChanges / slicerMaxChanges', () => {
  const viz: VizOptions = { from: { equal: false, value: 100 }, to: { equal: false, value: 1_000_000 } };

  it('changes one end while they stay in order', () => {
    expect(slicerMinChanges(viz, 200)).toEqual({ 'from.value': 200 });
    expect(slicerMinChanges(viz, 1_000_000)).toEqual({ 'from.value': 1_000_000 });
    expect(slicerMaxChanges(viz, 200)).toEqual({ 'to.value': 200 });
    expect(slicerMaxChanges(viz, 100)).toEqual({ 'to.value': 100 });
  });

  it('pulls the max up to a higher min', () => {
    expect(slicerMinChanges(viz, 2_000_000)).toEqual({ 'from.value': 2_000_000, 'to.value': 2_000_000 });
  });

  it('pulls the min down to a lower max', () => {
    expect(slicerMaxChanges(viz, 50)).toEqual({ 'to.value': 50, 'from.value': 50 });
    expect(slicerMaxChanges({}, -1)).toEqual({ 'to.value': -1, 'from.value': -1 });
  });
});

describe('slicerDateToggle', () => {
  it('starts dates from the first day of the year until now, without the default of the numbers', () => {
    const now = new Date(2026, 4, 10, 15, 30);
    expect(slicerDateToggle(true, now)).toEqual({
      'dynamicSettings.isNumber': false,
      'from.value': new Date(2026, 0, 1).getTime(),
      'to.value': now.getTime(),
      'default.setting': null
    });
  });

  it('goes back to numbers from 0 to a million, without the default of the dates', () => {
    expect(slicerDateToggle(false, new Date(2026, 4, 10))).toEqual({
      'dynamicSettings.isNumber': true,
      'from.value': 0,
      'to.value': 1_000_000,
      'default.setting': null
    });
  });
});

describe('slicerDateRangeChanges', () => {
  it('stores the first day from its start and the last day until its end', () => {
    const picked = [new Date(2026, 1, 3), new Date(2026, 1, 28)] as const;
    expect(slicerDateRangeChanges(picked)).toEqual({
      'from.value': new Date(2026, 1, 3).getTime(),
      'to.value': new Date(2026, 1, 28, 23, 59, 59, 999).getTime()
    });
    expect(picked[1]).toEqual(new Date(2026, 1, 28));
  });
});
