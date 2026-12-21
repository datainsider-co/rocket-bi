import type { ThemeConfig } from 'antd';
import { getDashboardTheme } from './dashboardThemes';

/**
 * antd's theme on the dashboard page, over the app's (`app/theme/appTheme.ts`): the dashboard theme's accent. A hex, as
 * antd derives a palette from it; the app's other colors are CSS variables, which the theme sets on the page
 * (`dashboardTheme.css`).
 */
export function dashboardAntdTheme(themeName: string): ThemeConfig {
  const { accent } = getDashboardTheme(themeName);
  return {
    token: { colorPrimary: accent },
    components: {
      Input: { hoverBorderColor: accent, activeBorderColor: accent },
      Tabs: { itemHoverColor: accent, itemActiveColor: accent }
    }
  };
}
