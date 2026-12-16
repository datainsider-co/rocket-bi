import { describe, expect, it } from 'vitest';
import { dashboardAntdTheme } from './dashboardAntdTheme';

describe('dashboardAntdTheme', () => {
  it.each([
    ['light_default', '#597fff'],
    ['light_theme1', '#e3a845'],
    ['light_theme2', '#a51adf'],
    ['light_theme3', '#1a86df'],
    ['light_theme4', '#222e38'],
    ['dark_theme1', '#597fff']
  ])("takes %s's accent as antd's primary color", (themeName, accent) => {
    const theme = dashboardAntdTheme(themeName);
    expect(theme.token?.colorPrimary).toBe(accent);
    expect(theme.components?.Input).toMatchObject({ hoverBorderColor: accent, activeBorderColor: accent });
    expect(theme.components?.Tabs).toMatchObject({ itemHoverColor: accent, itemActiveColor: accent });
  });

  it('falls back to the default accent for an unknown theme', () => {
    expect(dashboardAntdTheme('').token?.colorPrimary).toBe('#597fff');
  });

  it('leaves the rest to the app theme', () => {
    const { token, components } = dashboardAntdTheme('light_theme1');
    expect(Object.keys(token ?? {})).toEqual(['colorPrimary']);
    expect(Object.keys(components ?? {})).toEqual(['Input', 'Tabs']);
  });
});
