import { theme, type ThemeConfig } from 'antd';

export type ThemeMode = 'light' | 'dark';

type Tokens = NonNullable<ThemeConfig['token']>;
type Components = NonNullable<ThemeConfig['components']>;

/** v1 `--accent`. A hex, as antd derives a palette from it; mirrored in `themeVars.css` and `--color-brand`. */
const ACCENT = '#597fff';

/** v1 `--accent-2`: Login and the forgot password pages. */
const AUTH_ACCENT = '#0066ff';

/** The Roboto font from `web/src/themes`. */
const FONT_TOKEN: Tokens = {
  fontFamily: "Roboto, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
};

/** Shapes v1 uses on every page (`themes/scss/_button.scss`, `custom-boostrap-class.scss`): 4px corners, flat controls. */
const SHAPE_TOKEN: Tokens = {
  borderRadius: 4,
  borderRadiusLG: 4,
  borderRadiusSM: 2,
  colorBgMask: 'rgba(19, 19, 23, 0.7)',
  boxShadow: '0 2px 8px 0 rgba(0, 0, 0, 0.08)',
  boxShadowSecondary: '0 4px 4px 0 rgba(0, 0, 0, 0.08)'
};

const SHAPE_COMPONENTS: Components = {
  Button: { fontWeight: 500, primaryShadow: 'none', defaultShadow: 'none', dangerShadow: 'none' },
  Input: { activeShadow: 'none' },
  Select: { activeOutlineColor: 'transparent', optionSelectedFontWeight: 400 },
  Modal: { titleFontSize: 24, titleLineHeight: 1.4 }
};

/** v1's light colors (`themes/app-theme.scss`); the dark mode keeps what antd's dark algorithm derives. */
const LIGHT_TOKEN: Tokens = {
  colorBorder: '#d6d6d6',
  colorSplit: '#f0f0f0',
  colorBorderSecondary: '#f0f0f0',
  colorText: '#4f4f4f',
  colorTextSecondary: '#5f6368'
};

/** v1 tooltips are light (`themes/scss/custom-variables.scss`). */
const LIGHT_COMPONENTS: Components = {
  Tooltip: { colorBgSpotlight: '#fff', colorTextLightSolid: '#4f4f4f' }
};

/**
 * v1's control looks (`themes/scss/_button.scss`, `DiDropdown.scss`, `DiTab.vue`, `DiSlider.vue`, `DiToggle.vue`).
 * Colors that follow the dark mode or a dashboard's theme are CSS variables (`themeVars.css`, the dashboard's
 * `dashboardTheme.css`), which resolve wherever the component renders.
 */
const CONTROL_TOKEN: Tokens = {
  controlHeightLG: 40,
  controlPaddingHorizontal: 16,
  colorBgElevated: 'var(--menu-background-color)',
  controlItemBgHover: 'var(--hover-color)'
};

const CONTROL_COMPONENTS: Components = {
  Button: {
    colorPrimaryHover: 'var(--accent-hover-color)',
    colorPrimaryActive: 'var(--accent-active-color)',
    defaultBg: 'transparent',
    defaultColor: 'var(--secondary-text-color)',
    defaultHoverBg: 'var(--hover-color)',
    defaultHoverColor: 'var(--text-color)',
    defaultHoverBorderColor: '#d6d6d6',
    defaultActiveBg: 'var(--hover-color)',
    defaultActiveColor: 'var(--text-color)',
    defaultActiveBorderColor: '#d6d6d6',
    textHoverBg: 'var(--hover-color)'
  },
  Input: { hoverBorderColor: ACCENT, activeBorderColor: ACCENT },
  Select: { optionSelectedBg: 'var(--active-color)', optionActiveBg: 'var(--active-color)', optionPadding: '8px' },
  Dropdown: { paddingBlock: 12 },
  Tabs: { titleFontSize: 16, horizontalItemGutter: 32, itemHoverColor: ACCENT, itemActiveColor: ACCENT },
  Slider: { railSize: 6, handleSize: 14, handleSizeHover: 14, handleLineWidth: 2, handleLineWidthHover: 2, railBg: '#d8d8d8', railHoverBg: '#d8d8d8' },
  // The off track; as a page token it would also grey every placeholder and disabled text.
  Switch: { colorTextQuaternary: '#ccc', handleSizeSM: 10, trackHeightSM: 16, trackMinWidthSM: 27 },
  // v1 `DiTable`, `CustomTable`: 48px rows, no lines between the headers. `size="small"` keeps antd's lower rows.
  Table: {
    cellPaddingBlock: 12,
    cellPaddingInline: 12,
    cellPaddingBlockMD: 12,
    cellPaddingInlineMD: 12,
    cellFontSize: 14,
    headerBorderRadius: 4,
    headerSplitColor: 'transparent'
  },
  // v1 `DiButtonGroup.vue`. antd takes the 1px border off the padding, which leaves v1's 20px.
  Segmented: {
    controlHeight: 34,
    controlPaddingHorizontal: 21,
    trackPadding: 0,
    trackBg: 'var(--primary)',
    itemColor: 'var(--secondary-text-color)',
    itemSelectedBg: 'var(--accent)',
    itemSelectedColor: '#fff',
    boxShadowTertiary: 'none'
  }
};

/** v1's light colors of the page (`--primary`) and the tables (`--directory-*`, `--table-header-color`). */
const LIGHT_PAGE: Components = {
  Layout: { bodyBg: '#f2f2f7' },
  Table: {
    colorText: '#5f6368',
    headerBg: '#fafafb',
    headerColor: '#5f6368',
    headerSortActiveBg: '#fafafb',
    headerSortHoverBg: '#fafafb',
    bodySortBg: '#ffffff',
    rowHoverBg: '#f9faff',
    borderColor: '#0000000f'
  }
};

/** Adds tokens to components without dropping the ones they have. */
function mergeComponents(...parts: readonly Components[]): Components {
  const merged: Record<string, object> = {};
  for (const part of parts) {
    for (const [name, tokens] of Object.entries(part)) merged[name] = { ...merged[name], ...tokens };
  }
  return merged;
}

/** What Login and the pages behind it share. */
function baseTheme(mode: ThemeMode, colorPrimary: string) {
  const light = mode === 'light';
  return {
    algorithm: light ? theme.defaultAlgorithm : theme.darkAlgorithm,
    token: { colorPrimary, ...FONT_TOKEN, ...SHAPE_TOKEN, ...(light ? LIGHT_TOKEN : {}) },
    components: { ...SHAPE_COMPONENTS, ...(light ? LIGHT_COMPONENTS : {}) }
  } satisfies ThemeConfig;
}

/**
 * The antd theme of the whole app: v1's looks. What tokens don't reach is in `antdDefaults.css`. The dashboard page
 * adds its theme's accent on top (`features/dashboard/theme`).
 */
export function appTheme(mode: ThemeMode): ThemeConfig {
  const base = baseTheme(mode, ACCENT);
  return {
    ...base,
    token: { ...base.token, ...CONTROL_TOKEN },
    components: mergeComponents(base.components, CONTROL_COMPONENTS, mode === 'light' ? LIGHT_PAGE : {})
  };
}

/** Login and the forgot password pages: v1's brand blue and plain controls, with nothing of the app's theme. */
export function authTheme(mode: ThemeMode): ThemeConfig {
  return { ...baseTheme(mode, AUTH_ACCENT), inherit: false };
}
