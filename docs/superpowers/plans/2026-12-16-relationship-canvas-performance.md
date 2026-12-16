# Sơ đồ Relationship chạy được với warehouse lớn — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sơ đồ Relationship của web-v2 mở, kéo và zoom mượt với 500 bảng × khoảng 60 dòng cột, không đổi dữ liệu được lưu.

**Architecture:** Một hàm dựng node nhớ kết quả lần trước, nên bảng không đổi giữ nguyên object, và gắn sẵn kích thước cùng
vị trí từng dòng để React Flow khỏi vẽ ra mà đo. Canvas được `memo` và chỉ vẽ bảng trong màn hình. Dưới 40% zoom, bảng
chuyển sang loại node thứ hai chỉ có tên.

**Tech Stack:** React 19, TypeScript 7, `@xyflow/react` 12.12, antd 6, Tailwind 4, Vitest + Testing Library (jsdom, `css:
false`), oxlint, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-16-relationship-canvas-performance-design.md`

## Global Constraints

- Theo `web-v2/AGENTS.md` và skill `react-clean-code`: hàm thuần có test, mỗi file một component, props ≤ 7, test nằm cạnh
  code. Không thêm dependency. Không sửa `web/` (v1), server.
- Chữ trên giao diện và comment trong code bằng tiếng Anh, theo giọng của code hiện có.
- Số cố định: rộng 209, mỗi dòng 38, dòng cột đầu tiên ở y = 76 (nhãn database 38 + tiêu đề 38), ngưỡng thu gọn `zoom < 0.4`
  (đúng 40% vẫn là bảng đầy đủ). Chiều rộng và chiều cao dòng chỉ khai báo ở `tableNodeLayout.utils.ts`.
- Không sửa `useRelationshipEditActions.ts`, `GlobalRelationshipEditor.tsx`, `useTableDrop.ts`, `RelationshipPage.test.tsx`
  (nhánh `feat/haonn/v1-look-app-wide` đang sửa chúng).
- Không dùng `useUpdateNodeInternals` (id bảng có dấu `"` làm nó ném lỗi).
- Làm trong worktree riêng, nhánh `feat/haonn/relationship-canvas-performance` tách từ `main`. Commit bằng skill `/commit`,
  không có `Co-Authored-By`. Không push. Không commit `web-v2/.env.development`, `.claude/`, `docker/seed-relationships.mjs`.
- Cuối mỗi task, trong `web-v2/`: `pnpm typecheck && pnpm lint && pnpm test:run` đều qua.

## Review Focus

1. Xoá một bảng rồi thả lại chính nó ở chỗ khác: bảng hiện ở chỗ mới, không phải chỗ cũ còn nhớ (Task 2).
2. Discard sau khi kéo bảng: bảng về đúng chỗ cũ dù node trước đó đã được nhớ (Task 2).
3. Nối vào một cột đang ẩn của bảng thu gọn: thêm một dòng ở giữa, các dòng dưới và đường nối của chúng dời xuống theo
   (Task 2).
4. Bảng không có cột nào để hiện, hoặc không có tên: vẫn thấy khung và nhãn ở cả hai mức zoom (Task 1, Task 4).
5. Zoom qua mốc 40% khi menu "Remove connection" đang mở hoặc đang kéo dở một đường nối: menu đóng, trang không lỗi
   (Task 5, thử tay).

---

## File Structure

Trong `web-v2/src/shared/relationship/`:

| File | Việc |
|---|---|
| `tableNodeLayout.utils.ts` (mới) | Kích thước của bảng, vị trí từng dòng, biến CSS tương ứng |
| `tableNodes.utils.ts` (mới) | Dựng node để vẽ, giữ nguyên object của bảng không đổi |
| `TableOutlineView.tsx` (mới) | Bảng thu gọn khi zoom xa |
| `relationshipGraph.utils.ts` | Bỏ `toTableNodes`; thêm loại node thứ hai |
| `useRelationshipEditor.ts` | Dùng hàm dựng node mới, biết đang zoom xa hay không |
| `RelationshipCanvas.tsx`, `RelationshipEditorView.tsx` | `memo`, props ổn định, chỉ vẽ trong màn hình |
| `TableNodeView.tsx`, `RelationshipEditor.css`, `canvasZoom.utils.ts`, `relationship.fixtures.ts` | Sửa nhỏ |

---

### Task 1: Kích thước bảng tính được bằng code

**Files:**
- Create: `web-v2/src/shared/relationship/tableNodeLayout.utils.ts`, `tableNodeLayout.utils.test.ts`
- Modify: `curvedPath.utils.ts`, `RelationshipEdgeView.tsx`, `RelationshipConnectionLine.tsx` (đổi nơi import
  `TABLE_NODE_WIDTH`), `RelationshipCanvas.tsx`, `RelationshipEditor.css`

**Interfaces:**
- Produces:
  - `TABLE_NODE_WIDTH = 209` (chuyển từ `curvedPath.utils.ts`), `TABLE_ROW_HEIGHT = 38`
  - `TABLE_LAYOUT_VARS: CSSProperties` = `{ '--relationship-table-width': '209px', '--relationship-row-height': '38px' }`, dựng
    từ hai hằng số trên
  - `tableNodeHeight(rowCount: number): number`, `tableRowTop(index: number): number`
  - `interface TableNodeLayout { readonly measured: { width: number; height: number }; readonly handles: NodeHandle[] }`
  - `tableNodeLayout(columns: readonly RelationshipColumn[]): TableNodeLayout` (`NodeHandle`, `Position` từ `@xyflow/react`)

- [ ] **Step 1: Tạo worktree và lấy mốc.** Dùng skill `superpowers:using-git-worktrees`, nhánh như Global Constraints. Chép
  spec và plan này từ checkout chính vào worktree (chúng chưa commit), commit `Design and plan the relationship canvas
  performance work`. Chạy `pnpm install --frozen-lockfile` rồi `pnpm test:run` trong `web-v2/`, ghi lại số file và số test.

- [ ] **Step 2: Viết test**

```ts
const col = (name: string) => ({ name, type: 'string' });

it('sizes a table by its rows, under the database name and the header', () => {
  expect(tableNodeHeight(3)).toBe(190);
  expect(tableRowTop(0)).toBe(76);
  expect(tableRowTop(2)).toBe(152);
});

it('gives each row a handle that covers it', () => {
  expect(tableNodeLayout([col('id'), col('city')])).toEqual({
    measured: { width: 209, height: 152 },
    handles: [
      { id: 'id', type: 'source', position: Position.Left, x: 0, y: 76, width: 209, height: 38 },
      { id: 'city', type: 'source', position: Position.Left, x: 0, y: 114, width: 209, height: 38 }
    ]
  });
});

it('still has a size without rows', () => {
  expect(tableNodeLayout([])).toEqual({ measured: { width: 209, height: 76 }, handles: [] });
});

it('gives the CSS the same numbers', () => {
  expect(TABLE_LAYOUT_VARS).toEqual({ '--relationship-table-width': '209px', '--relationship-row-height': '38px' });
});
```

- [ ] **Step 3: Chạy, phải fail.** `pnpm vitest run src/shared/relationship/tableNodeLayout.utils.test.ts`, lỗi không tìm thấy
  module.
- [ ] **Step 4: Viết `tableNodeLayout.utils.ts`** theo Interfaces.
- [ ] **Step 5: Cho CSS dùng chung số.** Truyền `style={TABLE_LAYOUT_VARS}` cho `<ReactFlow>`. Trong `RelationshipEditor.css`,
  `209px` thành `var(--relationship-table-width)` và ba chỗ `height: 38px` (nhãn database, tiêu đề, dòng) thành
  `var(--relationship-row-height)`. Kiểm: `grep -nE "209px|38px" src/shared/relationship/RelationshipEditor.css` không ra gì.
- [ ] **Step 6: Chạy cả bộ kiểm tra**, phải qua.
- [ ] **Step 7: Commit** `Compute a table's size and rows in code`.

---

### Task 2: Bảng không đổi thì giữ nguyên node

**Files:**
- Create: `web-v2/src/shared/relationship/tableNodes.utils.ts`, `tableNodes.utils.test.ts`
- Modify: `relationshipGraph.utils.ts` và test của nó (bỏ `toTableNodes`; test của nó chuyển sang file mới),
  `useRelationshipEditor.ts`, `TableNodeView.tsx`

**Interfaces:**
- Consumes: `tableNodeLayout` (Task 1); `relatedColumns`, `visibleColumns`, `TableBaseNode`, `TableNode`, `TableNodeData` sẵn có.
- Produces:
  - `interface TableNodeActions { readonly onToggleExpand: (tableId: string) => void; readonly onRemove: ((tableId: string) => void) | undefined }`
  - `interface TableNodesInput { readonly nodes: readonly TableBaseNode[]; readonly connections: Connections; readonly expanded: ReadonlySet<string> }`
  - `createTableNodeBuilder(actions: TableNodeActions): (input: TableNodesInput) => TableNode[]`
  - `sameTableDrawing(a: DrawnTable, b: DrawnTable): boolean`, với `DrawnTable = Pick<NodeProps<TableNode>, 'id' | 'data' | 'isConnectable'>`

- [ ] **Step 1: Viết test.** Dùng lại `tableA`, `tableB`, `aToB`, `CONNECTIONS` của `relationshipGraph.utils.test.ts` (chép
  sang), thêm `tableC` cùng kiểu. `ACTIONS` là hai `vi.fn`, `NONE = new Set<string>()`.

```ts
const [a, b, c] = toBaseNodes([tableA, tableB, tableC], {}) as [TableBaseNode, TableBaseNode, TableBaseNode];
const input = { nodes: [a, b, c], connections: CONNECTIONS, expanded: NONE };

it('keeps the nodes of the other tables while one moves', () => {
  const build = createTableNodeBuilder(ACTIONS);
  const before = build(input);
  const after = build({ ...input, nodes: [{ ...a, position: { x: 5, y: 6 } }, b, c] });

  expect(after[0]?.position).toEqual({ x: 5, y: 6 });
  expect(after[0]?.data).toBe(before[0]?.data);
  expect(after[1]).toBe(before[1]);
  expect(after[2]).toBe(before[2]);
});

it('rebuilds only the tables a new connection joins, and makes room for a hidden column', () => {
  const build = createTableNodeBuilder(ACTIONS);
  const before = build(input);
  const nameToB = makeConnection({ tableId: 'a', column: 'name' }, { tableId: 'b', column: 'id' });
  const after = build({ ...input, connections: { ...CONNECTIONS, [nameToB.key]: nameToB } });

  expect(before[0]?.handles?.map(h => [h.id, h.y])).toEqual([['id', 76], ['city', 114]]);
  expect(after[0]?.handles?.map(h => [h.id, h.y])).toEqual([['id', 76], ['name', 114], ['city', 152]]);
  expect(after[0]?.measured).toEqual({ width: 209, height: 190 });
  expect(after[1]).toBe(before[1]); // `b.id` was joined already
  expect(after[2]).toBe(before[2]);
});

it('rebuilds only the table that expands', () => {
  const build = createTableNodeBuilder(ACTIONS);
  const before = build(input);
  const after = build({ ...input, expanded: new Set(['c']) });

  expect(after[2]?.data.columns).toEqual(tableC.columns);
  expect([after[0] === before[0], after[1] === before[1]]).toEqual([true, true]);
});

it('gives every table its size and rows, so none has to be drawn to be measured', () => {
  for (const node of createTableNodeBuilder(ACTIONS)(input)) {
    expect({ measured: node.measured, handles: node.handles }).toEqual(tableNodeLayout(node.data.columns));
  }
});

it('puts a table where it is now after it was removed and added, or moved back', () => {
  const build = createTableNodeBuilder(ACTIONS);
  build({ ...input, nodes: [{ ...a, position: { x: 900, y: 900 } }, b, c] });
  build({ ...input, nodes: [b, c] });

  expect(build({ ...input, nodes: [b, c, toBaseNode(tableA, { x: 7, y: 8 })] })[2]?.position).toEqual({ x: 7, y: 8 });
  expect(build(input)[0]?.position).toEqual({ x: 0, y: 0 });
});

it('draws a table again only for its id, data or whether it can be joined', () => {
  const drawn = { id: 'a', data: createTableNodeBuilder(ACTIONS)(input)[0]!.data, isConnectable: true };
  expect(sameTableDrawing(drawn, { ...drawn })).toBe(true);
  expect(sameTableDrawing(drawn, { ...drawn, id: 'b' })).toBe(false);
  expect(sameTableDrawing(drawn, { ...drawn, data: { ...drawn.data } })).toBe(false);
  expect(sameTableDrawing(drawn, { ...drawn, isConnectable: false })).toBe(false);
});
```

  Chuyển sang đây, đổi cách gọi: test `adds the shown columns, joins and expansion to each node` và `offers Remove only when
  given`. Bỏ `keeps what React Flow measured` (kích thước giờ là số tính sẵn).

- [ ] **Step 2: Chạy, phải fail** vì chưa có module.
- [ ] **Step 3: Viết `tableNodes.utils.ts`.** Hàm dựng nhớ một `Map` theo id bảng của **lần gọi gần nhất**, thay cả map mỗi lần gọi
  để bảng đã xoá không còn lại. Với mỗi bảng:
  - `data`, `measured`, `handles` dùng lại khi `table` là cùng object, `expanded` bằng nhau, và tập cột đã nối bằng nhau **theo
    nội dung** (`relatedColumns` trả `Set` mới mỗi lần).
  - Cả node dùng lại khi thêm điều kiện base node là cùng object.
- [ ] **Step 4: Chạy test của file này**, phải qua.
- [ ] **Step 5: Nối vào hook.** Trong `useRelationshipEditor`: hàm dựng tạo bằng `useMemo` theo `[toggleExpand, onRemove]` (mất cache
  chỉ tốn một lần dựng lại), `nodes` là `useMemo` gọi nó. Xoá `toTableNodes`. `TableNodeView` thành `memo(TableNodeViewImpl,
  sameTableDrawing)`; sửa câu cuối trong doc comment của nó, vì chiều cao giờ được tính sẵn.
- [ ] **Step 6: Chạy cả bộ kiểm tra**, phải qua.
- [ ] **Step 7: Commit** `Redraw only the tables that change on the relationship canvas`.

---

### Task 3: Canvas chỉ vẽ lại khi cần, và chỉ vẽ trong màn hình

**Files:**
- Modify: `RelationshipEditorView.tsx`, `RelationshipCanvas.tsx`, `relationship.fixtures.ts`,
  `web-v2/src/features/dashboard/relationship/RelationshipModal.test.tsx` (chỉ comment)
- Test: `web-v2/src/shared/relationship/RelationshipEditorView.test.tsx`,
  `web-v2/src/features/data-warehouse/relationship/offscreenTables.test.tsx` (đều mới)

**Interfaces:**
- Consumes: node đã có `measured` và `handles` (Task 2). Thiếu chúng thì React Flow vẫn vẽ hết mọi bảng lúc mở.
- Produces: `RelationshipCanvas` là component `memo`, props giữ nguyên (`graph`, `editable`, `drop`, `emptyHint`).

- [ ] **Step 1: Viết test cho canvas.** Trong `RelationshipEditorView.test.tsx`, `vi.mock('@xyflow/react')` giữ mọi export thật
  nhưng thay `ReactFlow` bằng component đếm số lần render (`vi.hoisted`). `GRAPH` có mảng rỗng và các `vi.fn` cố định;
  `zoomAt(label)` trả về `ZoomControls`.

```tsx
it('leaves the canvas alone when only the zoom changes', () => {
  const { rerender } = render(<RelationshipEditorView {...PROPS} graph={{ ...GRAPH }} zoom={zoomAt('100%')} />);
  const before = renders.count;
  rerender(<RelationshipEditorView {...PROPS} graph={{ ...GRAPH }} zoom={zoomAt('80%')} />);

  expect(screen.getByRole('button', { name: 'Reset zoom' })).toHaveTextContent('80%');
  expect(renders.count).toBe(before);
});

it('draws the canvas again when its tables change', () => {
  const { rerender } = render(<RelationshipEditorView {...PROPS} graph={GRAPH} zoom={ZOOM} />);
  const before = renders.count;
  rerender(<RelationshipEditorView {...PROPS} graph={{ ...GRAPH, nodes: [] }} zoom={ZOOM} />);
  expect(renders.count).toBeGreaterThan(before);
});
```

- [ ] **Step 2: Viết test cho bảng ngoài màn hình.** `offscreenTables.test.tsx` dựng trang như `setup` của
  `RelationshipPage.test.tsx`, với `RELATIONSHIP_JSON` mà `adhocAnalysisregions` ở `{ left: 5000, top: 5000 }`.

```tsx
it('does not draw a table outside the canvas, and opening the page changes nothing', async () => {
  // sau khi `sales` hiện ra trong panel
  expect(within(region).queryByText('regions')).not.toBeInTheDocument();
  expect(within(region).getByRole('button', { name: 'Save' })).toBeDisabled();
});

it('saves the tables and joins that are not drawn', async () => {
  // Remove `orders` bằng menu của nó, bấm Save
  expect(json['views']).toEqual([RELATIONSHIP_JSON.views[0], RELATIONSHIP_JSON.views[2]]);
  expect(json['relationships']).toMatchObject([{ field_pairs: [{}, {}] }]); // sales–regions, joined on two columns
  expect(json['extra_data']).toEqual({
    table_positions: { sampleV2Sales: { left: 360, top: 40 }, adhocAnalysisregions: { left: 5000, top: 5000 } }
  });
});
```

- [ ] **Step 3: Chạy hai file, phải fail**: canvas render lại khi zoom đổi, và `regions` vẫn được vẽ.
- [ ] **Step 4: Sửa `RelationshipEditorView`.** Nó nhận cả `editor`, là object mới mỗi lần render, nên dựng `CanvasGraph` bằng `useMemo`
  từ đúng sáu field của type đó rồi mới truyền xuống.
- [ ] **Step 5: Sửa `RelationshipCanvas`.** Bọc `memo`; `openMenu` và `closeMenu` thành `useCallback` (hàm mới làm mọi đường nối
  render lại khi kéo bảng); thêm `onlyRenderVisibleElements`.
- [ ] **Step 6: Chạy toàn bộ test relationship**:
  `pnpm vitest run src/shared/relationship src/features/dashboard/relationship src/features/data-warehouse/relationship`.
  jsdom không có layout nên React Flow coi canvas là 500 × 500, và `regions` của fixture ở `left: 720` sẽ không được vẽ. Đổi vị
  trí đó trong fixture thành `{ left: 0, top: 300 }`; không nới lỏng kiểm tra nào. Sửa comment "keeps the nodes hidden as
  unmeasured" trong `RelationshipModal.test.tsx`, vì điều đó không còn đúng.
- [ ] **Step 7: Chạy cả bộ kiểm tra**, phải qua.
- [ ] **Step 8: Commit** `Draw only the tables on screen on the relationship canvas`.

---

### Task 4: Thu gọn bảng khi zoom dưới 40%

> **Sửa ngày 2026-12-17:** khi làm xong, loại node `table-outline` được bỏ; mỗi bảng tự đọc mức zoom khi vẽ (commit 6a34c414
> và b5ad30fe). Lý do ở mục 5 của bản thiết kế. Những chỗ bên dưới nói về loại node thứ hai là cách làm ban đầu.

**Files:**
- Create: `web-v2/src/shared/relationship/TableOutlineView.tsx`, `TableOutlineView.test.tsx`, `useRelationshipEditor.test.tsx`
- Modify: `canvasZoom.utils.ts`, `relationshipGraph.utils.ts`, `tableNodes.utils.ts` (cùng test của ba file),
  `useRelationshipEditor.ts`, `RelationshipCanvas.tsx`, `TableNodeView.tsx`, `RelationshipEditor.css`

**Interfaces:**
- Consumes: `tableNodeHeight`, `tableRowTop` (Task 1); `createTableNodeBuilder`, `sameTableDrawing` (Task 2).
- Produces:
  - `OUTLINE_ZOOM = 0.4`, `isOutlineZoom(zoom: number): boolean` trong `canvasZoom.utils.ts`
  - `TABLE_OUTLINE_NODE_TYPE = 'table-outline'`, `NO_NAME = '<<noname>>'` (chuyển từ `TableNodeView.tsx`) trong
    `relationshipGraph.utils.ts`; `TableNode` nhận cả hai loại node
  - `TableNodesInput` thêm `readonly outline: boolean`; node trả về có `type` theo nó
  - `TableOutlineView` (`memo` với `sameTableDrawing`), nhận `NodeProps<TableNode>`

- [ ] **Step 1: Viết test cho hàm thuần**

```ts
it.each([[0.1, true], [0.39, true], [0.4, false], [1, false]])('at zoom %d, outline is %s', (zoom, expected) => {
  expect(isOutlineZoom(zoom)).toBe(expected);
});

it('changes only the type of the nodes when zoomed out, and keeps them while another table moves', () => {
  const build = createTableNodeBuilder(ACTIONS);
  const detailed = build({ ...input, outline: false });
  const outlined = build({ ...input, outline: true });

  expect(detailed.map(n => n.type)).toEqual(['table', 'table', 'table']);
  expect(outlined.map(n => n.type)).toEqual(['table-outline', 'table-outline', 'table-outline']);
  expect(outlined[0]?.data).toBe(detailed[0]?.data);
  expect(build({ ...input, outline: true, nodes: [{ ...a, position: { x: 1, y: 1 } }, b, c] })[1]).toBe(outlined[1]);
});
```

- [ ] **Step 2: Viết test cho hook.** `renderHook` trả cả `useRelationshipEditor(DATA, { editable: true, allowTableEdit: true })` và
  `useStoreApi()`, wrapper `ReactFlowProvider`, `DATA = { info: new RelationshipInfo(RELATIONSHIP_JSON), columns: {} }`.

```tsx
it('outlines the tables below 40% and brings them back, without counting as a change', () => {
  act(() => result.current.store.setState({ transform: [0, 0, 0.3] }));
  expect(result.current.editor.nodes.map(node => node.type)).toEqual(Array(3).fill(TABLE_OUTLINE_NODE_TYPE));

  act(() => result.current.store.setState({ transform: [0, 0, 0.4] }));
  expect(result.current.editor.nodes.map(node => node.type)).toEqual(Array(3).fill(TABLE_NODE_TYPE));
  expect(result.current.editor.dirty).toBe(false);
});
```

- [ ] **Step 3: Viết test cho view.** Render `<ReactFlow>` trong `ReactFlowProvider` với node do `createTableNodeBuilder` dựng
  (`outline: true`) và `nodeTypes` trỏ tới `TableOutlineView`.

```tsx
it('shows only the name, and a hidden row for each joined column', async () => {
  // tableA: cột id, name, city; nối ở city
  expect(await screen.findByText('a')).toBeInTheDocument();
  expect(screen.queryByText('city')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Actions of a' })).not.toBeInTheDocument();
  expect([...container.querySelectorAll('[data-handleid]')].map(h => h.getAttribute('data-handleid'))).toEqual(['city']);
});

it('labels a table without a name or columns', async () => {
  // tableA với tblName '' và columns []
  expect(await screen.findByText('<<noname>>')).toBeInTheDocument();
});
```

- [ ] **Step 4: Thêm `outline: false` vào `input` của các test ở Task 2, rồi chạy, phải fail.**
- [ ] **Step 5: Viết phần hàm thuần và hook.** Hook lấy `outline` bằng `useStore(state => isOutlineZoom(state.transform[2]))` (boolean,
  nên chỉ render lại khi qua mốc) và đưa vào hàm dựng. Cả hai nơi dùng hook đã nằm trong `ReactFlowProvider`.
- [ ] **Step 6: Viết `TableOutlineView`** và đăng ký trong `nodeTypes`:
  - Thẻ ngoài: class `relationship-table` + `TABLE_DRAG_HANDLE_CLASS` (kéo được ở mọi chỗ), `position: relative`, cao
    `tableNodeHeight(columns.length)`.
  - Khung bắt đầu sau một dòng trống 38 (chỗ của tên database), nền `--relationship-header-bg`, viền mảnh, chữ 28px, dòng 34px,
    padding `2px 8px`, xuống dòng giữa từ, phần thừa bị cắt; `title` là tên đầy đủ.
  - Mỗi cột trong `related`: một thẻ `absolute` ở `tableRowTop(index)` theo thứ tự trong `columns`, rộng 100%, cao một dòng, chứa
    `Handle` cùng `id`, `type`, `position`, `className` như ở `TableNodeView`, `isConnectable={false}`.
- [ ] **Step 7: Chạy cả bộ kiểm tra**, phải qua.
- [ ] **Step 8: Commit** `Show only table names when the relationship canvas is zoomed out`.

---

### Task 5: Kiểm tra trong trình duyệt, đo lại, ghi tài liệu

**Files:**
- Modify: `web-v2/docs/DATA_WAREHOUSE.md`

Script đo nằm ở `/tmp/claude-1000/s/946887296199/scratchpad/prof/` (`prof.mjs`, `join.mjs`), là đồ tạm, không commit. Chúng tự nhân
dữ liệu của `docker/seed-relationships.mjs` trong response, không ghi gì lên server. Nếu thư mục đã bị dọn thì viết lại theo
bảng Mục tiêu của spec.

- [ ] **Step 1: Chạy dev server của worktree** ở cổng 3002: thêm một cấu hình trỏ vào `web-v2` của worktree trong
  `.claude/launch.json` (không commit), không chạy bằng Bash.
- [ ] **Step 2: Đo kịch bản nặng**, ba lần mỗi lệnh, lấy trung vị của p95:

```bash
cd /tmp/claude-1000/s/946887296199/scratchpad/prof && SCRATCH=/tmp/claude-1000/s/946887296199/scratchpad COOKIE=ssid node prof.mjs http://localhost:3002 5 --rows=60
```
```bash
cd /tmp/claude-1000/s/946887296199/scratchpad/prof && SCRATCH=/tmp/claude-1000/s/946887296199/scratchpad COOKIE=ssid node prof.mjs http://localhost:3002 5 --rows=60 --fit
```

  Phải đạt: đứng lâu nhất lúc mở ≤ 500 ms; kéo ≤ 50 ms; zoom ≤ 70 ms; sau Fit content kéo ≤ 50 ms, pan ≤ 50 ms, `dom` ≤ 10.000.
  Với 100 bảng (`prof.mjs http://localhost:3002 1`), kéo khoảng 17 ms. Không đạt thì dừng và báo số đo, không hạ mục tiêu.
- [ ] **Step 3: Nối cột sau khi zoom xa rồi gần**: `node join.mjs http://localhost:3002 1 --rows=2` (cùng
  thư mục và biến môi trường như trên). Ở cả hai dòng `join`, số đường
  nối sau phải hơn trước đúng 1.
- [ ] **Step 4: So ảnh** ở 100% và sau Fit content giữa cổng 3001 (code cũ) và 3002 (`prof.mjs ... 1 --shot`, thêm `--fit`): bảng và
  đường nối trùng vị trí; sau Fit content chỉ nội dung bảng khác.
- [ ] **Step 5: Thử tay** trên trang Relationship, rồi trong cửa sổ Relationship của một dashboard ở chế độ xem và sửa: kéo bảng ở
  hai mức zoom, xoá đường nối ở hai mức zoom, Expand / Collapse, Remove, thả bảng từ cây, Discard, Full screen; zoom qua 40%
  khi menu "Remove connection" đang mở và khi đang kéo dở một đường nối. Console không có lỗi. **Không bấm Save** trên dữ liệu
  seed; nếu cần thử Save thì chạy lại `node docker/seed-relationships.mjs` sau đó.
- [ ] **Step 6: Đo bản production**: `pnpm build --outDir` vào thư mục tạm, `vite preview`, chạy lại Step 2, ghi số.
- [ ] **Step 7: Ghi vào `DATA_WAREHOUSE.md`** một mục "Hiệu năng sơ đồ Relationship (2026-12-16)" sau phần DW9: bốn cách làm, vì
  sao phải có `measured` và loại node riêng, bảng số đo trước / sau, và việc chưa kiểm được trên M1.
- [ ] **Step 8: Chạy** `pnpm typecheck && pnpm lint && pnpm test:run && pnpm build`, phải qua. Số test không ít hơn mốc ở Task 1.
- [ ] **Step 9: Commit** `Document the relationship canvas performance work`.
