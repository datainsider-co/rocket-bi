/** Links to RocketBI web pages, in the shape web-v2 routes them (`shared/routing/idParam.ts`). */

/** Lower-case ASCII words joined by `-`, Vietnamese accents removed: `Báo cáo Q1` → `bao-cao-q1`. */
export function toSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function dashboardUrl(webUrl: string, dashboardId: number, name: string): string {
  return `${webUrl.replace(/\/+$/, '')}/dashboard/${toSlug(name)}-${dashboardId}`;
}
