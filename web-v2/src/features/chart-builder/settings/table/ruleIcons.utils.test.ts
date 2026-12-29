import { describe, expect, it } from 'vitest';
import { ICON_STYLES, iconStyleRules } from './formattingTabs.utils';
import { isSameIcon, RULE_ICONS } from './ruleIcons.utils';

describe('RULE_ICONS', () => {
  it("holds v1's 225 icons once each, without the variation selector v1 left before the second", () => {
    expect(new Set(RULE_ICONS).size).toBe(225);
    expect(RULE_ICONS).toHaveLength(225);
    expect(RULE_ICONS.slice(0, 3)).toEqual(['🅰', '🅱️', '🆎']);
    expect(RULE_ICONS.filter(icon => icon.trim() === '' || icon.startsWith('\u{FE0F}'))).toEqual([]);
  });

  it("offers every icon of the styles' rules", () => {
    const icons = ICON_STYLES.flatMap(style => iconStyleRules(style.value)).map(rule => String(rule['value']));
    expect(icons.filter(icon => !RULE_ICONS.some(offered => isSameIcon(offered, icon)))).toEqual([]);
  });
});

describe('isSameIcon', () => {
  it('takes an icon with and without its variation selector as one', () => {
    expect(isSameIcon('⚫\u{FE0F}', '⚫')).toBe(true);
    expect(isSameIcon('⚫', '⚪')).toBe(false);
  });
});
