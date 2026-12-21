import { describe, expect, it } from 'vitest';
import { theme } from 'antd';
import { appTheme, authTheme } from './appTheme';

describe('appTheme', () => {
  it('uses v1 colors and light tooltips in light mode', () => {
    const light = appTheme('light');
    expect(light.algorithm).toBe(theme.defaultAlgorithm);
    expect(light.token).toMatchObject({ colorPrimary: '#597fff', borderRadius: 4, colorText: '#4f4f4f', colorBorder: '#d6d6d6' });
    expect(light.components?.Tooltip).toEqual({ colorBgSpotlight: '#fff', colorTextLightSolid: '#4f4f4f' });
  });

  it('keeps the shapes but not the light colors in dark mode', () => {
    const dark = appTheme('dark');
    expect(dark.algorithm).toBe(theme.darkAlgorithm);
    expect(dark.token).toMatchObject({ colorPrimary: '#597fff', borderRadius: 4 });
    expect(dark.token).not.toHaveProperty('colorText');
    expect(dark.token).not.toHaveProperty('colorBorder');
    expect(dark.components?.Tooltip).toBeUndefined();
    expect(dark.components?.Button).toMatchObject({ fontWeight: 500, primaryShadow: 'none' });
  });

  it("takes v1's accent and control looks in both modes", () => {
    for (const mode of ['light', 'dark'] as const) {
      const { token, components } = appTheme(mode);
      expect(token).toMatchObject({ colorPrimary: '#597fff', controlPaddingHorizontal: 16, colorBgElevated: 'var(--menu-background-color)' });
      expect(components?.Button).toMatchObject({
        fontWeight: 500,
        primaryShadow: 'none',
        colorPrimaryHover: 'var(--accent-hover-color)',
        defaultHoverBg: 'var(--hover-color)'
      });
      expect(components?.Tabs).toMatchObject({ titleFontSize: 16, horizontalItemGutter: 32 });
    }
  });

  it("has v1's page background in light mode only", () => {
    expect(appTheme('light').components?.Layout).toEqual({ bodyBg: '#f2f2f7' });
    expect(appTheme('dark').components?.Layout).toBeUndefined();
  });

  it("gives tables v1's rows at the default and middle sizes, not the small one", () => {
    const table = appTheme('light').components?.Table;
    expect(table).toMatchObject({
      cellPaddingBlock: 12,
      cellPaddingInline: 12,
      cellPaddingBlockMD: 12,
      cellPaddingInlineMD: 12,
      headerSplitColor: 'transparent'
    });
    expect(table).toMatchObject({
      headerBg: '#fafafb',
      headerColor: '#5f6368',
      colorText: '#5f6368',
      bodySortBg: '#ffffff',
      rowHoverBg: '#f9faff',
      borderColor: '#0000000f'
    });
    expect(table).not.toHaveProperty('cellPaddingBlockSM');
  });

  it("keeps antd's table colors in dark mode", () => {
    const table = appTheme('dark').components?.Table;
    expect(table).toMatchObject({ cellPaddingBlock: 12 });
    expect(table).not.toHaveProperty('headerBg');
    expect(table).not.toHaveProperty('colorText');
  });

  it("draws Segmented as v1's button group", () => {
    expect(appTheme('light').components?.Segmented).toMatchObject({
      controlHeight: 34,
      controlPaddingHorizontal: 21,
      trackPadding: 0,
      trackBg: 'var(--primary)',
      itemSelectedBg: 'var(--accent)',
      itemSelectedColor: '#fff'
    });
  });
});

describe('authTheme', () => {
  it('keeps the brand blue and takes nothing from the app around it', () => {
    const light = authTheme('light');
    expect(light).toMatchObject({ inherit: false, token: { colorPrimary: '#0066ff', borderRadius: 4, colorText: '#4f4f4f' } });
    expect(light.components?.Button).not.toHaveProperty('defaultHoverBg');
    expect(light.components?.Tabs).toBeUndefined();
  });

  it('follows the dark mode', () => {
    const dark = authTheme('dark');
    expect(dark.algorithm).toBe(theme.darkAlgorithm);
    expect(dark.token).not.toHaveProperty('colorText');
  });
});
