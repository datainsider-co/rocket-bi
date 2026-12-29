import type { CSSProperties } from 'react';
import type { Dashboard } from '@/core/dashboard/Dashboard';
import type { BorderInfo, DashboardSetting, RadiusInfo } from '@/core/dashboard/DashboardSetting';
import { SizeUnit } from '@/core/dashboard/DashboardSetting';
import type { Position, WidgetId } from '@/core/dashboard/Position';
import { nestedWidgetIds, type TabItem } from '@/core/dashboard/Widget';
import { ApiErrorReason, isApiError } from '@/shared/http/ApiError';
import { INVALID_SHARE_LINK_MESSAGE } from '@/shared/session/shareLink';

/**
 * `color` at `opacity` percent. v1 rewrote hex colors to `#rrggbbaa` and gave up on anything else; `color-mix` does the
 * same for every CSS color, `var(...)` included.
 */
export function withAlpha(color: string, opacity: number): string {
  if (opacity >= 100) return color;
  return `color-mix(in srgb, ${color} ${Math.max(0, opacity)}%, transparent)`;
}

export function radiusCss({ topLeft, topRight, bottomRight, bottomLeft }: RadiusInfo): string {
  if (topLeft === topRight && topLeft === bottomRight && topLeft === bottomLeft) {
    return topLeft === 0 ? '0' : `${topLeft}px`;
  }
  return `${topLeft}px ${topRight}px ${bottomRight}px ${bottomLeft}px`;
}

export function borderColorCss(border: BorderInfo): string {
  return withAlpha(border.color, border.colorOpacity);
}

function sizeCss(size: number, unit: string): string {
  return unit === SizeUnit.Auto ? 'auto' : `${size}${unit}`;
}

/**
 * The variables `DashboardPage.css` reads (v1 `DashboardDetail.dashboardCssStyle`). `--dashboard-padding` is set only
 * when the setting stores a padding; without it the stylesheet's own padding applies.
 */
export function dashboardCssVars(setting: DashboardSetting): CSSProperties {
  const { background, backgroundImage: image, border, size, padding } = setting;
  return {
    ...(padding !== undefined && { '--dashboard-padding': `${padding}px` }),
    '--dashboard-background-color': withAlpha(background.color, background.opacity),
    '--dashboard-background-image': image.path ? `url(${JSON.stringify(image.path)})` : 'none',
    '--dashboard-background-filter': `brightness(${image.brightness}%) contrast(${image.contrast}%) grayscale(${image.grayscale}%) opacity(${image.opacity}%)`,
    '--dashboard-border-radius': radiusCss(border.radius),
    '--dashboard-content-width': sizeCss(size.width, size.widthUnit),
    '--dashboard-stroke-width': `${border.width}px`,
    '--dashboard-stroke-color': borderColorCss(border)
  } as CSSProperties;
}

/** Positions of the widgets placed directly on the dashboard, not inside a tab or filter panel. */
export function topLevelPositions(dashboard: Dashboard): Record<WidgetId, Position> {
  const nested = nestedWidgetIds(dashboard.widgets);
  return Object.fromEntries(Object.entries(dashboard.positions).filter(([id]) => !nested.has(Number(id))));
}

/** Positions of one tab's widgets, in the tab's own grid. Widgets without a stored position are left out. */
export function tabPositions(dashboard: Dashboard, tab: TabItem): Record<WidgetId, Position> {
  const positions: Record<WidgetId, Position> = {};
  for (const id of tab.widgetIds) {
    const position = dashboard.positions[id];
    if (position) positions[id] = position;
  }
  return positions;
}

/**
 * Whether a scroller is past `ratio` of the way to its end (v1 `onScrollDashboard`, 1%): the header then casts a
 * shadow on the dashboard. Never when there is nothing to scroll.
 */
export function isScrolledPast(scrollTop: number, scrollHeight: number, clientHeight: number, ratio = 0.01): boolean {
  const range = scrollHeight - clientHeight;
  return range > 0 && scrollTop / range > ratio;
}

export function isNotFoundError(error: unknown): boolean {
  return isApiError(error) && (error.status === 404 || error.reason === 'not_found');
}

function isNotAllowedError(error: unknown): boolean {
  return isApiError(error) && (error.reason === 'not_allowed' || error.status === 403);
}

/** `not_authenticated` is the server's answer to a visitor whose token is unknown or revoked. */
function isRefusedLinkError(error: unknown): boolean {
  return isNotAllowedError(error) || isNotFoundError(error) || (isApiError(error) && error.reason === ApiErrorReason.notAuthenticated);
}

/** v1 `DashboardStore.handleError` messages; a visitor is told about their link instead. */
export function dashboardErrorMessage(error: unknown, isVisitor = false): string {
  if (isVisitor && isRefusedLinkError(error)) return INVALID_SHARE_LINK_MESSAGE;
  if (isNotAllowedError(error)) return "You don't have permission to view dashboard";
  if (isNotFoundError(error)) return 'Dashboard not found';
  return 'Load dashboard error!';
}
