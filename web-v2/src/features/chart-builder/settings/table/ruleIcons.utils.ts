import ruleIcons from './ruleIcons.json';

/** The icons a rule can show (v1 `FormattingOptions.getIcons`). */
export const RULE_ICONS: readonly string[] = ruleIcons;

const plain = (icon: string) => icon.replaceAll('\u{FE0F}', '');

/** Whether two texts are one icon: the styles write some without the variation selector that the list has. */
export function isSameIcon(one: string, other: string): boolean {
  return plain(one) === plain(other);
}
