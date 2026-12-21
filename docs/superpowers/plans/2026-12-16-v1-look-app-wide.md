# Giao diện v1 thành mặc định của web-v2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mọi trang sau đăng nhập mặc định mang giao diện v1; trong menu Data Warehouse, dialog, hộp xác nhận và thông báo
cũng theo v1.

**Architecture:** Style đang nằm trong `features/dashboard/theme` chuyển lên `app/theme` (token trong `appTheme`, biến CSS
ở `:root`, CSS chỉnh antd trong `@layer components`); dashboard chỉ còn ghi đè accent và giá trị biến. Khung dialog và
hộp xác nhận của dashboard chuyển sang `shared/dialogs`, một `ConfirmProvider` ở gốc app. Đầu trang và menu trái mỗi thứ
một component trong `shared/layout`.

**Tech Stack:** React 19, TypeScript 7, antd 6.6 (CSS-in-JS trong `@layer antd`), Tailwind 4 không preflight, React Router
8, react-hook-form + zod, Vitest + Testing Library (`css: false`), Storybook 10, oxlint, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-16-v1-look-app-wide-design.md`

## Global Constraints

- Theo `web-v2/AGENTS.md` và skill `react-clean-code`. `shared/` và `app/` không import từ `features/` (ngoại lệ sẵn có:
  `app/router.tsx`, `app/layout`). Không sửa `web/`, không sửa server, không thêm dependency vào `web-v2/package.json`.
- Dashboard, chart builder, Login, quên mật khẩu không đổi hình, trừ ba ngoại lệ ở mục "Kiểm tra" của spec.
- Không đổi hành vi của dialog: chiều rộng, câu chữ, kiểm tra lỗi, ô được focus khi mở, cách đóng (bấm ngoài, Esc, Cancel
  lúc đang lưu).
- My Data, Share, Data Ingestion, Settings, chart builder: giữ nguyên `modal.confirm`, `message.*` và `Modal` của chúng.
- CSS chỉnh antd nằm trong `@layer components`.
- Màu nhấn `#597fff`, hover `#3463ff`; nền trang `#f2f2f7`. `#0066ff` chỉ còn ở Login, tab của dialog Add Text
  (`TextEditor.css`) và màu hàm trong ô soạn code (`codeEditor.utils.ts`).
- Chữ trên giao diện bằng tiếng Anh.
- Việc khác chạy song song: `docs/superpowers/plans/2026-12-16-metrics-v1-look.md` bắt đầu sau Task 4 của plan này và sửa bố
  cục trong `metrics/`. Ở `metrics/`, plan này chỉ sửa đúng những file được nêu tên.
- Commit bằng skill `/commit` của repo, không có dòng `Co-Authored-By`. Không commit `web-v2/.env.development`, `.claude/`,
  `docker/seed-relationships.mjs`. Không push.
- Cuối mỗi task, trong `web-v2/`: `pnpm typecheck && pnpm lint && pnpm test:run` đều qua (mốc trước khi sửa: 369 file,
  5061 test), rồi chạy lại nhóm ảnh "không đổi" của Task 1.

## Review Focus

1. Mở hộp xác nhận khi đang có dialog khác, hoặc khi Relationship đang toàn màn hình (lớp phủ `z-index: 1100`): hộp phải
   nằm trên cùng (Task 6).
2. Một câu hỏi mới đến khi câu cũ còn mở (bấm Back của trình duyệt lúc hộp Discard đang mở): câu cũ được coi là từ chối,
   điều hướng không bị kẹt (Task 6).
3. Bấm nút đồng ý hai lần liên tiếp: việc chỉ chạy một lần (Task 6).
4. Mở hộp xác nhận từ dashboard theme Anzac (biến CSS của theme nằm trên `<body>`): hộp vẫn màu `#597fff` (Task 6).
5. Bấm ra ngoài hoặc Esc ở Join, Manage Fields, SQL Query, Save ETL khi đang gõ dở: không mất dữ liệu như hôm nay (Task 6,
   Task 10).

---

## File Structure

```
web-v2/src/app/theme/
  appTheme.ts            # appTheme(mode): mặc định v1; authTheme(mode): look cũ cho Login
  themeVars.css          # mới: biến CSS v1 ở :root và .app-theme; bộ dark
  antdDefaults.css       # mới: CSS chỉnh antd, chuyển từ dashboardAntd.css
  ThemeContext.tsx       # + data-theme-mode trên <html>, popover không mũi tên
web-v2/src/shared/layout/
  PageHeader.tsx         # + to; tiêu đề 24px, đường kẻ
  SideNav.tsx, SideNavButton.tsx, sideNav.css   # mới: menu trái và nút New
web-v2/src/shared/dialogs/   # chuyển từ features/dashboard/dialogs
  CustomDialog.tsx  HeaderDialog.tsx  ConfirmDialogView.tsx  ConfirmContext.tsx  dialogs.css  Dialogs.stories.tsx
web-v2/src/shared/toast/useToast.ts     # + info
web-v2/src/features/dashboard/theme/    # dashboardAntdTheme.ts, dashboardAntd.css: chỉ còn phần riêng của dashboard
```

Xoá: `features/directory/listing/table/{DirectoryTableTheme.tsx,directoryTable.theme.ts,directoryTable.theme.test.ts}`,
`features/dashboard/dialogs/`.

---

### Task 1: Nhánh mới và ảnh chụp trước khi sửa

**Files:** không có file nào trong repo.

**Interfaces:**
- Produces: thư mục tạm ngoài repo (gọi là `$SHOTS`) có hai bộ ảnh; lệnh `npx playwright test unchanged` báo lệch từng
  pixel so với trước khi sửa.

- [x] **Step 1:** Tạo worktree riêng, nhánh `feat/haonn/v1-look-app-wide` từ `feat/haonn/semantic-metrics-web`
  (`superpowers:using-git-worktrees`); không đổi nhánh ở thư mục gốc vì có phiên khác đang làm ở đó. Chạy
  `pnpm install --frozen-lockfile` trong `web-v2/`. Chép spec và plan này sang rồi commit; không commit
  `2026-12-16-metrics-v1-look.md` của phiên khác. Mọi lệnh từ đây chạy trong worktree.

- [x] **Step 2:** Chạy dev server riêng, không đụng server cổng 3000 của người dùng:
  `cd web-v2 && VITE_API_TARGET=http://127.0.0.1:8080 pnpm dev --port 3001 --strictPort`. Trang Metrics cần backend demo:
  thêm một server nữa với `VITE_API_TARGET=http://127.0.0.1:18080`, cổng 3002. Chỉ dừng những server tự mở.

- [x] **Step 3:** Trong `$SHOTS`: `npm init -y && npm i @playwright/test@1.49.1` (Chromium build 1148 đã có trong
  `~/.cache/ms-playwright`, không tải thêm). Viewport 1440×900, đăng nhập một lần bằng tài khoản local trong
  `web-v2/AGENTS.md` rồi dùng lại `storageState`.

- [x] **Step 4:** `unchanged.spec.ts`, mỗi cảnh một `toHaveScreenshot` với `animations: 'disabled'`, `maxDiffPixels: 0`:
  - Dashboard "v2 Sample" và "v2 Filters" ở chế độ xem và sửa; menu Adding; menu của một widget; một popover bộ lọc; dialog
    Rename và View As; hộp xác nhận xoá widget (đóng bằng No).
  - "v2 Sample" với theme Anzac: dùng `page.route` đổi `setting.theme_name` trong response tải dashboard thành
    `light_theme1`, không lưu gì xuống server. Chụp trang, dialog Rename, hộp xác nhận xoá widget.
  - Chart builder: tab Build, tab Settings, một dropdown đang mở.
  - `/login`, quên mật khẩu bước 1.

- [x] **Step 5:** `changed.spec.ts`, mỗi cảnh lưu vào `$SHOTS/$PHASE/<tên>.png` (`PHASE=before|after`): mọi màn và dialog ở
  dòng thứ hai, thứ ba, dark mode và mobile 375px trong bảng "Kiểm tra" của spec.

- [x] **Step 6:** Chạy `npx playwright test unchanged --update-snapshots`, rồi chạy lại không có cờ. Expected: PASS. Cảnh nào
  tự lệch khi chưa sửa gì thì thêm chờ hoặc `mask`, đến khi hai lần liên tiếp PASS. Chạy `PHASE=before` cho `changed`.

---

### Task 2: Màu và control mặc định

**Files:**
- Create: `src/app/theme/themeVars.css`, `src/app/theme/antdDefaults.css`, `src/features/auth/AuthLayout.test.tsx`
- Modify: `src/app/global.css`, `src/app/theme/appTheme.ts`, `src/app/theme/ThemeContext.tsx`,
  `src/features/auth/AuthLayout.tsx`, `src/features/dashboard/theme/{dashboardAntdTheme.ts,dashboardAntd.css,dashboardTheme.css}`,
  `src/features/data-warehouse/metrics/preview/previewChart.utils.test.ts`
- Test: `src/app/theme/appTheme.test.ts`, `src/app/theme/ThemeContext.test.tsx`,
  `src/features/dashboard/theme/dashboardAntdTheme.test.ts`

**Interfaces:**
- Produces: `appTheme(mode: ThemeMode): ThemeConfig`, `authTheme(mode: ThemeMode): ThemeConfig`; class CSS `app-theme` (đặt
  lại biến của app bên trong một dashboard theme khác); thuộc tính `data-theme-mode="light|dark"` trên `<html>`; các biến ở
  bảng Step 4.

- [x] **Step 1: Viết test**

```ts
// appTheme.test.ts (sửa hai test cũ: colorPrimary '#597fff'; thêm)
it("takes v1's accent and control looks in both modes", () => {
  for (const mode of ['light', 'dark'] as const) {
    const { token, components } = appTheme(mode);
    expect(token).toMatchObject({ colorPrimary: '#597fff', controlPaddingHorizontal: 16, colorBgElevated: 'var(--menu-background-color)' });
    expect(components?.Button).toMatchObject({ fontWeight: 500, primaryShadow: 'none', colorPrimaryHover: 'var(--accent-hover-color)', defaultHoverBg: 'var(--hover-color)' });
    expect(components?.Tabs).toMatchObject({ titleFontSize: 16, horizontalItemGutter: 32 });
  }
});
it("has v1's page background in light mode only", () => {
  expect(appTheme('light').components?.Layout).toEqual({ bodyBg: '#f2f2f7' });
  expect(appTheme('dark').components?.Layout).toBeUndefined();
});
describe('authTheme', () => {
  it('keeps the brand blue and takes nothing from the app around it', () => {
    const theme = authTheme('light');
    expect(theme).toMatchObject({ inherit: false, token: { colorPrimary: '#0066ff', borderRadius: 4, colorText: '#4f4f4f' } });
    expect(theme.components?.Button).not.toHaveProperty('defaultHoverBg');
    expect(theme.components?.Tabs).toBeUndefined();
  });
});

// ThemeContext.test.tsx: sau cú bấm đầu tiên của test "toggles..."
expect(document.documentElement).toHaveAttribute('data-theme-mode', 'dark');

// dashboardAntdTheme.test.ts: giữ hai test đầu (thêm Tabs), bỏ test thứ ba (đã ở appTheme)
expect(theme.components?.Tabs).toMatchObject({ itemHoverColor: accent, itemActiveColor: accent });
it('leaves the rest to the app theme', () => {
  expect(Object.keys(dashboardAntdTheme('light_theme1').token ?? {})).toEqual(['colorPrimary']);
  expect(Object.keys(dashboardAntdTheme('light_theme1').components ?? {})).toEqual(['Input', 'Tabs']);
});

// AuthLayout.test.tsx (trong ThemeProvider)
it('keeps the brand blue for what it holds', () => {
  expect(screen.getByRole('main').closest('.auth-layout')).toHaveStyle({ '--color-brand': '#0066ff' });
});
```

- [x] **Step 2:** `pnpm vitest run src/app/theme src/features/auth/AuthLayout.test.tsx src/features/dashboard/theme`.
  Expected: FAIL.

- [x] **Step 3: `appTheme.ts`.** `authTheme(mode)` = nội dung `appTheme` hôm nay cộng `inherit: false`. `appTheme(mode)` =
  phần đó với `colorPrimary: '#597fff'`, cộng toàn bộ `token` và `components` đang có trong `dashboardAntdTheme('light_default')`
  (gộp theo từng component), cộng `Layout: { bodyBg: '#f2f2f7' }` ở light. `dashboardAntdTheme` chỉ còn `colorPrimary`,
  `Input.{hoverBorderColor, activeBorderColor}`, `Tabs.{itemHoverColor, itemActiveColor}`, đều bằng accent.

- [x] **Step 4: `themeVars.css`.** Selector sáng `:root, .app-theme`; tối `:root[data-theme-mode='dark'],
  :root[data-theme-mode='dark'] .app-theme`.

| Biến | Sáng | Tối |
|---|---|---|
| `--primary` | `#f2f2f7` | `#141414` |
| `--secondary` | `#fff` | `#1f1f1f` |
| `--text-color` | `#4f4f4f` | `rgba(255,255,255,.85)` |
| `--secondary-text-color` | `#5f6368` | `rgba(255,255,255,.65)` |
| `--accent` / `--accent-hover-color` / `--accent-active-color` / `--accent-text-color` | `#597fff` / `#3463ff` / `#4160c2` / `#fff` | như sáng |
| `--hover-color` | `#f9faff` | `rgba(255,255,255,.08)` |
| `--active-color` | `#597fff0d` | `rgba(89,127,255,.2)` |
| `--menu-background-color` | `#fff` | `#1f1f1f` |
| `--menu-shadow` | `0 4px 4px 0 #00000014` | `0 4px 12px 0 rgba(0,0,0,.5)` |
| `--modal-background-color` | `var(--secondary)` | `var(--secondary)` |
| `--input-background-color` | `var(--primary)` | `#2a2a2a` |
| `--danger` | `#ea6b6b` | như sáng |

- [x] **Step 5: `antdDefaults.css`.** Chuyển mọi rule của `dashboardAntd.css` sang, trừ nhóm `.dashboard-context-menu` (ở
  lại). Thay tiền tố `.dashboard-page ` bằng `:root ` để giữ nguyên độ ưu tiên của selector. Ba rule của `.ant-btn` thêm
  `:where(:not(.auth-layout *))` để Login không đổi. Import `themeVars.css` và `antdDefaults.css` trong `global.css`, ngay
  sau hai dòng import Tailwind, để chúng đứng trước mọi CSS của feature.

- [x] **Step 6:** `global.css`: `--color-brand: #597fff`. Xoá biến không ai dùng `--accent-2` trong `dashboardTheme.css`; đổi
  màu cột trong `previewChart.utils.test.ts` sang `#597fff`.

- [x] **Step 7:** `ThemeProvider` ghi `document.documentElement.dataset.themeMode = mode` trong `useEffect` và truyền
  `popover={{ arrow: false }}` cho `ConfigProvider`. `AuthLayout` bọc nội dung trong `ConfigProvider theme={authTheme(mode)}`,
  thẻ ngoài cùng có class `auth-layout` và style `--color-brand: #0066ff`.

- [x] **Step 8:** Chạy lại lệnh ở Step 2. Expected: PASS. Chạy nhóm ảnh "không đổi". Expected: chỉ lệch ở các ngoại lệ của
  spec; duyệt từng ảnh lệch rồi cập nhật riêng ảnh đó. Lệch khác là lỗi phải sửa.

- [x] **Step 9:** Mở một trang bất kỳ ngoài dashboard, bật Dark mode: menu xổ xuống, popover, dialog đọc được.

- [x] **Step 10:** Commit: "Make v1's accent and control looks the app's default".

---

### Task 3: Bảng, nhóm tab, nút chữ

**Files:**
- Modify: `src/app/theme/appTheme.ts`, `src/app/theme/antdDefaults.css`,
  `src/features/directory/listing/DirectoryListingPage.tsx`,
  `src/features/directory/listing/table/{DirectoryTable.tsx,EmptyListing.tsx,cells/DirectoryNameCell.tsx}`
- Delete: ba file theme bảng ở File Structure
- Test: `src/app/theme/appTheme.test.ts`

**Interfaces:**
- Consumes: `appTheme`, biến CSS của Task 2.

- [x] **Step 1: Viết test**

```ts
it("gives tables v1's rows at the default and middle sizes, not the small one", () => {
  const table = appTheme('light').components?.Table;
  expect(table).toMatchObject({ cellPaddingBlock: 12, cellPaddingInline: 12, cellPaddingBlockMD: 12, cellPaddingInlineMD: 12, headerSplitColor: 'transparent' });
  expect(table).toMatchObject({ headerBg: '#fafafb', headerColor: '#5f6368', colorText: '#5f6368', bodySortBg: '#ffffff', rowHoverBg: '#f9faff', borderColor: '#0000000f' });
  expect(table).not.toHaveProperty('cellPaddingBlockSM');
});
it("keeps antd's table colors in dark mode", () => {
  expect(appTheme('dark').components?.Table).toMatchObject({ cellPaddingBlock: 12 });
  expect(appTheme('dark').components?.Table).not.toHaveProperty('headerBg');
});
it("draws Segmented as v1's button group", () => {
  expect(appTheme('light').components?.Segmented).toMatchObject({ controlHeight: 34, controlPaddingHorizontal: 21, trackPadding: 0, trackBg: 'var(--primary)', itemSelectedBg: 'var(--accent)', itemSelectedColor: '#fff' });
});
```

- [x] **Step 2:** `pnpm vitest run src/app/theme`. Expected: FAIL.

- [x] **Step 3:** Chuyển token của `directoryTableTheme` vào `appTheme` (màu chỉ ở light), thêm hai token `MD`. `Segmented`
  như test, cộng `itemColor: 'var(--secondary-text-color)'`, `boxShadowTertiary: 'none'`. `controlPaddingHorizontal` là 21
  vì antd trừ 1px viền, ra đúng 20px.

- [x] **Step 4:** `antdDefaults.css`:
  - `:root .ant-segmented .ant-segmented-item-selected { color: #fff }`, để ô đang chọn vẫn đọc được khi nhóm tab bị khoá
    lúc sửa schema.
  - `:root .ant-btn-variant-text.ant-btn-color-default:where(:not(.dashboard-page *, .auth-layout *))`: `font-weight: 400`,
    `color: var(--secondary-text-color)`.

- [x] **Step 5:** My Data bỏ `DirectoryTableTheme`, giữ `<div className="flex min-h-0 flex-1 flex-col">` quanh bảng. Trong ô và
  nền: `--directory-name-color` thành `var(--text-color)`, `--directory-panel-bg` thành `var(--secondary)`.

- [x] **Step 6:** Lệnh ở Step 2. Expected: PASS. So ảnh My Data trước và sau: bảng không đổi. Databases, Schema: dòng 48px;
  kết quả query: chiều cao dòng như trước. Nhóm ảnh "không đổi": PASS.

- [x] **Step 7:** Commit: "Give every table, tab group and text button v1's look".

---

### Task 4: Đầu trang và nút phụ

**Files:**
- Create: `src/shared/layout/PageHeader.test.tsx`, `src/shared/layout/PageHeader.stories.tsx`
- Modify: `src/shared/layout/PageHeader.tsx`, `src/features/directory/listing/header/ListingHeader.tsx`, các file ở Step 4

**Interfaces:**
- Produces: `PageHeader({ icon, title, to?: string, trail?, actions? })`; có `to` thì tiêu đề là link.

- [x] **Step 1: Viết test**

```tsx
it('names the page in a heading', …);      // getByRole('heading', { name: 'Databases' }), không có link
it('links the title when it has somewhere to go', () => {
  // to="/mydata", trong MemoryRouter
  expect(within(screen.getByRole('heading', { name: 'My Data' })).getByRole('link')).toHaveAttribute('href', '/mydata');
});
it('shows the trail and the actions', …);  // cả hai node đều có trong banner
```

- [x] **Step 2:** `pnpm vitest run src/shared/layout`. Expected: FAIL ở test link.

- [x] **Step 3:** `PageHeader`: tiêu đề 24px, weight 500, letter-spacing .2px, line-height 1.4; icon 24px màu `#5f6368`
  (`var(--secondary-text-color)`), cách chữ 16px; dưới cùng là đường kẻ 0.5px màu `var(--text-color)`, opacity .2, cách trên
  8px, cách nội dung 16px. `ListingHeader` dựng lại trên `PageHeader` (`to` = `section.path`, `trail` = `Breadcrumb` hiện có,
  `actions` = Refresh). Story có ba trạng thái: thường, có link và breadcrumb, có nút.

- [x] **Step 4:** Thêm `type="text"` cho đúng các nút sau, không đổi gì khác:

| File (trong `src/features/`) | Nút |
|---|---|
| `data-warehouse/databases/DatabasesView.tsx` | Refresh |
| `data-warehouse/schema/database-view/DatabasePanelView.tsx` | New table |
| `data-warehouse/schema/table-view/TableTabToolbar.tsx` | Edit, Add Measure / Add Calculated Field |
| `data-warehouse/schema/rls/RlsPoliciesView.tsx` | Edit RLS |
| `data-warehouse/metrics/list/MetricsHeader.tsx` | Certify selected, Rescan |
| `data-warehouse/metrics/detail/MetricHeaderView.tsx` | Edit |
| `data-cook/listing/EtlListingView.tsx`, `data-cook/history/EtlHistoryView.tsx` | Refresh |
| `directory/listing/header/ListingHeader.tsx` | Refresh |
| `ingestion/sources/DataSourcesHeader.tsx`, `ingestion/history/JobHistoryView.tsx` | Refresh |
| `ingestion/jobs/JobsListingView.tsx` | Force Sync |
| `ingestion/jobs/JobsRefreshButton.tsx` | cả hai nút, khi không tự làm mới (`'default'` thành `'text'`) |
| `organization/users/list/UsersHeader.tsx` | Login Methods, Refresh |
| `data-source/config/DataSourceConfigHeader.tsx` | Update Schema, Refresh |

  Để nguyên (nút xoá, trong form, trong dialog, vùng kết quả): Delete của metric, Add column, Add policy, Add Chart, thanh
  tham số, Targets, hồ sơ người dùng.

- [x] **Step 5:** `pnpm vitest run src/shared/layout src/features/directory src/features/data-warehouse src/features/data-cook
  src/features/ingestion src/features/organization src/features/data-source`. Expected: PASS. Xem ảnh ở 1440px và 375px:
  không nút nào mất hoặc tràn.

- [x] **Step 6:** Commit: "Use one page header with v1's title and borderless buttons".

---

### Task 5: Menu trái

**Files:**
- Create: `src/shared/layout/{SideNav.tsx,SideNavButton.tsx,sideNav.css,SideNav.test.tsx,SideNav.stories.tsx}`
- Modify: `src/features/directory/layout/DirectorySidebar.tsx`, `src/features/data-cook/layout/DataCookSidebar.tsx`,
  `src/features/ingestion/layout/IngestionSidebar.tsx`, `src/features/organization/layout/OrganizationSidebar.tsx`

**Interfaces:**
- Produces:

```ts
interface SideNavItem { readonly key: string; readonly icon: string; readonly label: string; readonly to: string }
interface SideNavProps { label: string; items: readonly SideNavItem[]; active: string | undefined; action?: ReactNode }
SideNavButton(props: ButtonProps)   // nút trắng "New", icon mặc định di-icon-add; truyền hết props để Dropdown gắn được
```

- [x] **Step 1: Viết test**

```tsx
it('links every item and marks the one in use', () => {
  const nav = screen.getByRole('navigation', { name: 'Data Cook' });
  expect(within(nav).getAllByRole('link').map(link => link.textContent)).toEqual(['My ETL', 'Trash']);
  expect(within(nav).getByRole('link', { name: 'My ETL' })).toHaveAttribute('aria-current', 'page');
  expect(within(nav).getByRole('link', { name: 'Trash' })).not.toHaveAttribute('aria-current');
});
it('marks nothing without an active item', …);
it('puts the action above the links', …);   // compareDocumentPosition: nút đứng trước nav
```

- [x] **Step 2:** `pnpm vitest run src/shared/layout`. Expected: FAIL.

- [x] **Step 3:** `SideNav` giữ `Layout.Sider breakpoint="md" collapsedWidth={0} theme="light"` nền trong suốt, `width={226}`
  (menu 210 + cách 16). Bên trong là `<nav aria-label><ul>` gồm `<Link>` thường, không dùng antd `Menu`. Số đo trong
  `sideNav.css`, `@layer components`:
  - Mục: cao 33px, bo 8px, lề `8px 16px`, icon 16px cách chữ 8px, chữ 14px letter-spacing .6px màu `var(--secondary-text-color)`,
    các mục cách nhau 8px; hover `var(--active-color)`; đang chọn nền `var(--accent)`, chữ trắng weight 500. Tên dài cắt
    bằng `…`. Có viền focus khi đi bằng bàn phím.
  - `SideNavButton`: cao 33px, bo 16.5px, nền `var(--secondary)`, viền 1px cùng màu nền, bóng `0 2px 4px rgba(0,0,0,.1)`, chữ
    `var(--secondary-text-color)` 14px weight 500, icon cách chữ 10px; hover nền `var(--hover-color)` viền `#d6d6d6`; cách
    mục đầu 16px.

- [x] **Step 4:** Bốn sidebar chỉ còn ánh xạ section sang `SideNavItem` (My Data dùng `navLabel`, còn lại `title`) và nút New /
  New ETL. `aria-label` của `nav` giữ nguyên: Directory, Data Cook, Data Ingestion, Organization Settings.

- [x] **Step 5:** `pnpm vitest run src/shared/layout src/features/directory src/features/data-cook src/features/ingestion
  src/features/organization`. Expected: PASS, gồm `IngestionLayout.test.tsx` không sửa. Ở 375px menu vẫn thu gọn và mở lại
  được.

- [x] **Step 6:** Commit: "Share one side menu with v1's look".

---

### Task 6: Khung dialog và hộp xác nhận dùng chung

**Files:**
- Move: `src/features/dashboard/dialogs/*` sang `src/shared/dialogs/` (bằng `git mv`)
- Create: `src/shared/dialogs/{ConfirmContext,CustomDialog,HeaderDialog}.test.tsx`
- Modify: `src/app/AppProviders.tsx`, `.storybook/preview.tsx`; trong `src/features/dashboard/`: `detail/DashboardPage.tsx`,
  `theme/DashboardStoryFrame.tsx`, `controls/main-date/useMainDateFilter.ts`, `edit/{useWidgetEditActions.ts,useLeaveGuard.ts}`
  và các file import khung (`RenameModalView`, `ImageUrlModalView`, `SortTabsModalView`, `PickWidgetsModalView`,
  `TabStyleModalView`, `view-as/ViewAsModalView`)

**Interfaces:**
- Consumes: class `app-theme`, biến CSS của Task 2.
- Produces (từ `@/shared/dialogs/...`):

```ts
interface ConfirmRequest {
  title: string;
  message: ReactNode;
  okText: string;                             // bắt buộc; dashboard truyền 'Yes'
  cancelText?: string;                        // mặc định 'Cancel'; dashboard truyền 'No'
  onOk: () => void | Promise<unknown>;
  onCancel?: () => void;
}
function useConfirm(): (request: ConfirmRequest) => void;      // cùng một hàm qua mọi lần render
function ConfirmProvider(props: { children: ReactNode }): JSX.Element;

// Thêm vào props của CustomDialog và HeaderDialog:
maskClosable?: boolean;        // mặc định true: bấm ngoài thì đóng
keyboard?: boolean;            // mặc định true: Esc thì đóng
cancelWhileSaving?: boolean;   // mặc định false: đang lưu thì khoá mọi cách đóng, như dashboard hiện nay
onOpened?: () => void;         // khi dialog đã mở xong, để focus
// class header-dialog__panel: khối trắng var(--secondary), lề 24px, bo 4px, cho HeaderDialog grey
```

- [x] **Step 1: Viết test**

```tsx
// ConfirmContext.test.tsx
it('asks in a dialog named after the question', …);
  // getByRole('dialog', { name: 'Delete table' }); nút 'Cancel' và 'Delete'; message là ReactNode
it('works once and stays until the work is done', async () => {
  // onOk trả một promise treo; bấm Delete hai lần
  expect(onOk).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  // Esc: hộp vẫn còn; resolve promise: hộp biến mất
});
it('declines on Cancel and on Esc', …);                    // onCancel gọi 1 lần mỗi cách, onOk không gọi
it('declines the question a new one replaces', …);         // confirm(A), confirm(B): A.onCancel gọi 1 lần, chỉ còn hộp B
it('keeps a question asked while the last one was working', …);
  // A đang chạy, hỏi B, A xong: hộp B còn, A.onCancel không gọi
it('opens over other dialogs and out of the dashboard theme', () => {
  const wrap = screen.getByRole('dialog', { name: 'Delete table' }).closest('.ant-modal-wrap');
  expect(wrap).toHaveStyle({ zIndex: '1500' });
  expect(wrap?.closest('.app-theme')).not.toBeNull();
});
it('throws outside the provider', …);

// CustomDialog.test.tsx và HeaderDialog.test.tsx, cùng bộ test
it('closes on Esc and on a click outside by default', …);
it('keeps what was typed when it may not be dismissed', …);   // maskClosable={false} keyboard={false}: onCancel không gọi
it('locks while saving, unless cancelling is allowed', …);    // saving: Cancel disabled; + cancelWhileSaving: Cancel bấm được
it('tells when it is open', …);                               // onOpened gọi 1 lần
```

- [x] **Step 2:** `pnpm vitest run src/shared/dialogs`. Expected: FAIL.

- [x] **Step 3: Chuyển file và CSS.** `dialogs.css`: tiền tố `.dashboard-page ` thành `:root `; ô nhập của `custom-dialog` đổi
  `#f2f2f7` thành `var(--input-background-color)` (đọc được ở dark mode, dashboard vẫn ra `#f2f2f7`); thêm
  `header-dialog__panel`. Story bỏ decorator `DialogScope`, đổi title thành `Shared/Dialogs`.

- [x] **Step 4: `ConfirmDialogView`.** Đưa icon (`aria-hidden`) và tiêu đề vào prop `title` của `Modal` để dialog có tên; chỉnh
  CSS cho hình không đổi. Thêm `zIndex={1500}` và `rootClassName="app-theme"`.

- [x] **Step 5: `ConfirmProvider`.** Bỏ `DialogScope`, render thẳng `ConfirmDialogView`. Câu hỏi đang mở giữ trong ref để hàm
  `confirm` không đổi giữa các lần render (`useUnsavedGuard` để nó trong deps của effect) và không gọi `onCancel` bên trong
  hàm cập nhật state. Đặt provider một lần trong `AppProviders`, bên trong `AntApp`; `.storybook/preview.tsx` cũng vậy. Bỏ
  provider ở `DashboardPage` và `DashboardStoryFrame`.

- [x] **Step 6:** `useMainDateFilter` và `useWidgetEditActions` truyền `okText: 'Yes', cancelText: 'No'`. `useLeaveGuard` chỉ đổi
  import.

- [x] **Step 7:** `pnpm vitest run src/shared/dialogs src/features/dashboard src/features/chart-builder`. Expected: PASS. Nhóm
  ảnh "không đổi", gồm hộp xác nhận xoá widget ở cả hai theme: PASS.

- [x] **Step 8:** Commit: "Share the v1 dialog frames and confirm with the whole app".

---

### Task 7: Thay hộp xác nhận trong Data Warehouse và Data Cook

**Files:**
- Modify, trong `src/features/data-warehouse/`: `databases/useDeleteDatabase.ts`, `schema/useDeleteTable.ts`,
  `schema/formula-columns/useFormulaColumns.ts`, `schema/rls/useRlsEditor.ts`, `schema/schema-edit/useSchemaEditor.ts` (hai chỗ),
  `query-editor/useQueryParameters.ts`, `query-editor/analysis/useAnalysisCharts.ts`, `query-editor/table/useTableFromQuery.ts`,
  `metrics/detail/useCertifyActions.ts`
- Modify, trong `src/features/data-cook/`: `listing/useEtlActions.ts`, `editor/useEtlEditor.ts`, `editor/canvas/useNodeMenu.ts`,
  `editor/operators/manage-fields/useManageFields.ts`, `editor/operators/chart/useEtlChartBuilder.ts`
- Modify: `src/shared/routing/useUnsavedGuard.ts`, `src/shared/relationship/useRelationshipEditActions.ts`
- Test: `src/features/dashboard/relationship/RelationshipModal.test.tsx` (bọc thêm `ConfirmProvider`),
  `src/features/data-warehouse/schema/SchemaPage.test.tsx`, `src/features/data-warehouse/relationship/RelationshipPage.test.tsx`

**Interfaces:**
- Consumes: `useConfirm`, `ConfirmRequest` (Task 6).

- [x] **Step 1: Viết test.** `SchemaPage.test.tsx`: xoá bảng mở `getByRole('dialog', { name: 'Delete table' })`, Cancel thì
  `dropTable` không được gọi. `RelationshipPage.test.tsx`: có thay đổi, bấm "Discard Changes" rồi điều hướng đi nơi khác khi
  hộp còn mở: hộp đổi thành "Leave without saving?", bấm Stay thì URL không đổi và điều hướng lần nữa vẫn hỏi lại.

- [x] **Step 2:** Chạy hai file đó. Expected: FAIL.

- [x] **Step 3:** Đổi `modal.confirm({ title, content, okText, cancelText, onOk, onCancel })` thành
  `confirm({ title, message: content, … })`, giữ nguyên chữ và nhãn từng chỗ, bỏ `okButtonProps`. `useEtlActions` bỏ luôn
  trường `danger` của `ConfirmText`. Giữ `modal.warning` (`useTableFromQuery`) và `modal.error` (`useOperatorDialog`): đó là
  hộp báo tin một nút, không phải câu hỏi.

- [x] **Step 4:** `grep -rn "modal\.confirm" src/features/data-warehouse src/features/data-cook src/shared`. Expected: không có
  kết quả. `pnpm vitest run src/features/data-warehouse src/features/data-cook src/features/dashboard src/shared`. Expected:
  PASS; test cũ chỉ được sửa phần tìm phần tử, không sửa điều được kiểm.

- [ ] **Step 5:** Trên app: xoá field trong Manage Fields, Cancel khi builder Transform có thay đổi, Discard khi Relationship
  đang toàn màn hình. Hộp phải nằm trên cùng.

- [x] **Step 6:** Commit: "Ask with v1's confirm in Data Warehouse and Data Cook".

---

### Task 8: Thông báo

**Files:**
- Create: `src/shared/toast/useToast.test.tsx`, `src/shared/toast/useToast.stories.tsx`
- Modify: `src/shared/toast/{useToast.ts,toast.css}`, `src/shared/relationship/useRelationshipEditActions.ts`
- Modify, trong `src/features/data-warehouse/`: `relationship/{GlobalRelationshipEditor.tsx,useTableDrop.ts}`,
  `query-editor/{useResultExport.ts,table/useTableFromQuery.ts,analysis/useAnalysisSave.ts,analysis/useAnalysisCharts.ts}`,
  `databases/useDeleteDatabase.ts`, `schema/useDeleteTable.ts`, `schema/formula-columns/useFormulaColumns.ts`,
  `schema/rls/useRlsEditor.ts`, `schema/schema-edit/useSchemaEditor.ts`
- Modify, trong `src/features/data-cook/`: `listing/useEtlActions.ts`,
  `editor/{operators/useOperatorDialog.ts,operators/join/useJoinDialog.ts,source/useAddSource.ts,save/useSaveEtl.ts}`

**Interfaces:**
- Produces: `Toast` có thêm `info: (text: string) => void`.

- [x] **Step 1: Viết test**

```tsx
it.each([['success', 'Success'], ['error', 'Error'], ['info', 'Info']] as const)('shows a %s card titled %s', async (kind, title) => {
  // một nút gọi toast[kind]('Table sales deleted') trong <App>
  const card = await screen.findByRole('alert');   // antd gán role này cho mọi loại thẻ
  expect(card).toHaveTextContent(title);
  expect(card).toHaveTextContent('Table sales deleted');
});
```

- [x] **Step 2:** `pnpm vitest run src/shared/toast`. Expected: FAIL ở `info`.

- [x] **Step 3:** Thêm `info`: cùng thẻ, tiêu đề "Info" màu `var(--accent)`. Đổi `message.success / error / info` ở các file trên
  sang `useToast()`, giữ nguyên chữ. `useResultExport` giữ `message.loading`, chỉ đổi phần báo lỗi.

- [x] **Step 4:** `grep -rnE "message\.(success|error|info|warning)" src/features/data-warehouse src/features/data-cook
  src/shared/relationship`. Expected: không có kết quả. `pnpm vitest run src/shared src/features/data-warehouse
  src/features/data-cook src/features/dashboard/relationship`. Expected: PASS.

- [x] **Step 5:** Commit: "Show v1's toasts in Data Warehouse and Data Cook".

---

### Task 9: Sáu dialog khung hai nút

**Files:**
- Modify: sáu file ở bảng dưới, `src/shared/dialogs/dialogs.css`

**Interfaces:**
- Consumes: `CustomDialog` (Task 6). Mọi dialog truyền `width={520}` (chiều rộng hiện tại) và `onOpened` cho lệnh `setFocus`
  hiện có.

| File (trong `src/`) | Title / okText | Đang lưu |
|---|---|---|
| `shared/database-tree/CreateDatabaseModal.tsx` | Create Database / Create | `saving={isSubmitting} cancelWhileSaving` |
| `features/data-warehouse/schema/schema-edit/CreateTableModal.tsx` | Create Table / Create | không |
| `features/data-warehouse/query-editor/table/CreateTableFromQueryModal.tsx` | Create Table From Query / Create | `saving={creating} cancelWhileSaving` |
| `features/data-warehouse/query-editor/ParameterModal.tsx` | Config Parameter / Apply | không |
| `features/data-warehouse/query-editor/analysis/SaveAnalysisModal.tsx` | Save Analysis / Create | `saving={creating} cancelWhileSaving` |
| `features/data-cook/editor/EtlNameModal.tsx` | theo prop / Rename | không |

- [x] **Step 1:** `dialogs.css`: trong `custom-dialog`, `.ant-select:not(.ant-select-auto-complete)`, `.ant-input-number` và
  `.ant-picker` có nền `var(--input-background-color)`, không viền, không bóng, bo 4px, `min-height: 42px`. `textarea` giữ
  chiều cao theo `rows`, lề `12px`. Nhãn của `Form.Item`: 14px / 18px, cách ô 8px. Ô đang lỗi vẫn phải nhận ra được: giữ viền
  `var(--danger)` cho `.ant-input-status-error`, `.ant-select-status-error`, `.ant-picker-status-error`. (Loại trừ AutoComplete
  vì dialog View As của dashboard có CSS riêng.)

- [x] **Step 2:** Đổi sáu dialog. Nội dung, schema và câu chữ bên trong giữ nguyên.

- [x] **Step 3:** `pnpm vitest run src/shared/database-tree src/features/data-warehouse src/features/data-cook`. Expected: PASS
  không sửa test. Nhóm ảnh "không đổi" (Rename, View As): PASS.

- [ ] **Step 4:** Xem trên app: sáu dialog, Config Parameter với đủ bốn kiểu (text, number, date, list), một lần bấm Create khi
  để trống (thấy ô lỗi), và dark mode. Đặt cạnh Create Database của v1 ở `http://127.0.0.1:5050`.

- [x] **Step 5:** Commit: "Put the small Data Warehouse dialogs in v1's frame".

---

### Task 10: Tám dialog khung nút trên tiêu đề

**Files:**
- Modify: tám file ở bảng dưới, trong `src/features/data-cook/`
- Test: `src/features/data-cook/editor/operators/EtlOperatorDialogs.test.tsx`, `src/features/data-cook/editor/EtlSaveDialogs.test.tsx`

**Interfaces:**
- Consumes: `HeaderDialog` với `grey` và khối `header-dialog__panel` (Task 6).

| File | Title / actionName | Rộng | Cách đóng, đang lưu |
|---|---|---|---|
| `editor/operators/join/JoinDialogView.tsx` | theo `texts` | 720 | `maskClosable={false}` |
| `editor/operators/manage-fields/ManageFieldsDialogView.tsx` | theo `texts` | 1100 | `maskClosable={false}` |
| `editor/operators/manage-fields/ExpressionFieldModal.tsx` | Add Field hoặc Edit Field / Add hoặc Save | 640 | `maskClosable={false} keyboard={false}` |
| `editor/operators/manage-fields/FieldNameModal.tsx` | Edit Field / Save | 400 | mặc định |
| `editor/operators/sql/SqlQueryDialogView.tsx` | theo `texts` | 1200 | `maskClosable={false} keyboard={false}` |
| `editor/save/SaveEtlModalView.tsx` | Save ETL / Save | 560 | `maskClosable={false} saving={saving} cancelWhileSaving` |
| `editor/targets/PersistModalView.tsx` | Save to Data Warehouse / theo `okText` | 480 | mặc định |
| `listing/ForceRunModal.tsx` | Force Run / Force Run | 420 | `saving={isSubmitting} cancelWhileSaving` |

- [x] **Step 1: Viết test** trong hai file test ở trên: mở Join, Manage Fields, SQL Query và Save ETL, bấm ra ngoài
  (`.ant-modal-wrap`), dialog vẫn còn và giá trị đã gõ vẫn còn; riêng SQL Query thêm Esc. Các test này phải PASS ngay trên
  code cũ: chúng giữ hành vi hiện tại.

- [x] **Step 2:** `pnpm vitest run src/features/data-cook`. Expected: PASS.

- [x] **Step 3:** Đổi tám dialog. Nội dung đặt trong một `header-dialog__panel`; dialog con (`FieldNameModal`,
  `ExpressionFieldModal`, `WarehouseTablePicker`) nằm ngoài khối này. `SaveEtlModalView` đặt
  `max-h-[calc(100vh-200px)] overflow-x-hidden overflow-y-auto` lên khối trắng thay cho `styles.body`. Focus dùng `onOpened`.

- [x] **Step 4:** Chạy lại Step 2. Expected: PASS.

- [ ] **Step 5:** Xem trên app cả tám dialog ở 1440px, Save ETL ở cửa sổ cao 600px (cuộn được, nút vẫn thấy), và dark mode.

- [x] **Step 6:** Commit: "Put the Data Cook dialogs in v1's header frame".

---

### Task 11: Kiểm tổng và tài liệu

**Files:**
- Modify: `web-v2/AGENTS.md` (mục Styling), `web-v2/docs/DASHBOARD_STYLE.md`, `web-v2/docs/DATA_WAREHOUSE.md`

- [ ] **Step 1:** Trong `web-v2/`: `pnpm typecheck && pnpm lint && pnpm test:run && pnpm build`. Expected: đều qua.

- [ ] **Step 2:** `grep -rniE "0066ff" src`. Expected: chỉ còn `authTheme`, `AuthLayout` và test của chúng, `TextEditor.css`,
  `codeEditor.utils.ts`.

- [ ] **Step 3:** Chạy nhóm ảnh "không đổi": PASS. Chạy `changed` với `PHASE=after`, xem từng cặp trước / sau theo bảng "Kiểm
  tra" của spec; các màn có bản v1 thì mở thêm v1 cạnh bên. Ghi lại chỗ lệch không sửa và lý do.

- [ ] **Step 4:** Tài liệu. `AGENTS.md`: màu nhấn mới, `themeVars.css` / `antdDefaults.css`, class `app-theme`, `shared/dialogs`,
  `useConfirm`, `PageHeader`, `SideNav`. `DASHBOARD_STYLE.md`: phần nào đã thành mặc định chung và nằm ở đâu.
  `DATA_WAREHOUSE.md`: một mục ngắn về đợt này, và những thứ chưa làm (mục "Không làm" của spec).

- [ ] **Step 5:** Dừng các server tự mở, xoá `$SHOTS` sau khi người dùng đã xem. Commit: "Document the app-wide v1 look".
