import { describe, expect, it, vi } from 'vitest';
import { TableView } from '@/core/relationship/QueryView';
import { makeConnection, type RelationshipTable } from './relationship.utils';
import { toBaseNode, toBaseNodes, type TableBaseNode } from './relationshipGraph.utils';
import { tableNodeLayout } from './tableNodeLayout.utils';
import { createTableNodeBuilder, sameTableDrawing } from './tableNodes.utils';

const col = (name: string) => ({ name, type: 'string' });
const tableA: RelationshipTable = {
  id: 'a',
  dbName: 'db',
  tblName: 'a',
  view: new TableView({ db_name: 'db', tbl_name: 'a' }),
  columns: [col('id'), col('name'), col('city')]
};
const tableB: RelationshipTable = { ...tableA, id: 'b', tblName: 'b' };
const tableC: RelationshipTable = { ...tableA, id: 'c', tblName: 'c' };
const aToB = makeConnection({ tableId: 'a', column: 'city' }, { tableId: 'b', column: 'id' });
const CONNECTIONS = { [aToB.key]: aToB };
const ACTIONS = { onToggleExpand: vi.fn<(tableId: string) => void>(), onRemove: vi.fn<(tableId: string) => void>() };
const NONE = new Set<string>();

const [a, b, c] = toBaseNodes([tableA, tableB, tableC], {}) as [TableBaseNode, TableBaseNode, TableBaseNode];
const input = { nodes: [a, b, c], connections: CONNECTIONS, expanded: NONE, outline: false };

describe('createTableNodeBuilder', () => {
  it('adds the shown columns, joins and expansion to each node', () => {
    const [nodeA, nodeB] = createTableNodeBuilder(ACTIONS)({ ...input, expanded: new Set(['b']) });

    expect(nodeA?.data).toMatchObject({ table: tableA, expanded: false, onToggleExpand: ACTIONS.onToggleExpand });
    expect(nodeA?.data.columns.map(column => column.name)).toEqual(['id', 'city']);
    expect([...(nodeA?.data.related ?? [])]).toEqual(['city']);
    expect(nodeB?.data.expanded).toBe(true);
    expect(nodeB?.data.columns).toEqual(tableB.columns);
  });

  it('offers Remove only when given', () => {
    const remove = vi.fn<(tableId: string) => void>();
    const without = createTableNodeBuilder({ onToggleExpand: ACTIONS.onToggleExpand, onRemove: undefined });

    expect(without(input)[0]?.data.onRemove).toBeUndefined();
    expect(createTableNodeBuilder({ onToggleExpand: ACTIONS.onToggleExpand, onRemove: remove })(input)[0]?.data.onRemove).toBe(remove);
  });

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

  it('gives every table a new node with the same size and rows when zooming out, and again when zooming back in', () => {
    const build = createTableNodeBuilder(ACTIONS);
    const detailed = build({ ...input, outline: false });
    const outlined = build({ ...input, outline: true });
    const detailedAgain = build({ ...input, outline: false });

    expect(detailed.map(n => n.data.outline)).toEqual([false, false, false]);
    expect(outlined.map(n => n.data.outline)).toEqual([true, true, true]);
    expect(detailedAgain.map(n => n.data.outline)).toEqual([false, false, false]);
    // `a.id` is shown but not joined.
    expect(outlined[0]?.handles?.map(h => h.id)).toEqual(['id', 'city']);
    for (const [before, after] of [[detailed, outlined], [outlined, detailedAgain]] as const) {
      after.forEach((node, index) => {
        expect(node).not.toBe(before[index]);
        expect({ measured: node.measured, handles: node.handles }).toEqual({ measured: before[index]?.measured, handles: before[index]?.handles });
      });
    }
  });

  it('keeps the outlined nodes of the other tables while one moves', () => {
    const build = createTableNodeBuilder(ACTIONS);
    const before = build({ ...input, outline: true });
    const after = build({ ...input, outline: true, nodes: [{ ...a, position: { x: 1, y: 1 } }, b, c] });

    expect([after[1] === before[1], after[2] === before[2]]).toEqual([true, true]);
    expect(after[0]?.data).toBe(before[0]?.data);
  });

  it('gives every table its size and rows, so none has to be drawn to be measured', () => {
    for (const node of createTableNodeBuilder(ACTIONS)(input)) {
      expect({ measured: node.measured, handles: node.handles }).toEqual(tableNodeLayout(node.data.columns));
    }
  });

  it('keeps the computed size over one React Flow wrote on the base node', () => {
    const measured = { ...a, measured: { width: 1, height: 2 } };

    expect(createTableNodeBuilder(ACTIONS)({ ...input, nodes: [measured] })[0]?.measured).toEqual({ width: 209, height: 152 });
  });

  it('treats a table whose joins were all removed like one that never had any', () => {
    const build = createTableNodeBuilder(ACTIONS);
    const before = build({ ...input, connections: {} });
    const after = build({ ...input, connections: CONNECTIONS });
    const removed = build({ ...input, connections: {} });

    expect(after[0]).not.toBe(before[0]);
    expect(removed[2]).toBe(before[2]);
    expect(removed[0]?.data.columns.map(column => column.name)).toEqual(['id']);
  });

  it('rebuilds a table whose joined columns changed while their number stayed the same', () => {
    const build = createTableNodeBuilder(ACTIONS);
    const nameToB = makeConnection({ tableId: 'a', column: 'name' }, { tableId: 'b', column: 'id' });
    const before = build(input);
    const after = build({ ...input, connections: { [nameToB.key]: nameToB } });

    expect(after[0]?.data.columns.map(column => column.name)).toEqual(['id', 'name']);
    expect(after[1]).toBe(before[1]);
  });

  it('gives the rows of the new table when an id comes back with another table', () => {
    const build = createTableNodeBuilder(ACTIONS);
    build(input);
    const other: RelationshipTable = { ...tableA, columns: [col('id'), col('code')] };
    const after = build({ ...input, nodes: [toBaseNode(other, { x: 0, y: 0 }), b, c] });

    expect(after[0]?.data.columns.map(column => column.name)).toEqual(['id']);
    expect(after[0]?.data.table).toBe(other);
  });

  it('puts a table where it is now after it was removed and added, or moved back', () => {
    const build = createTableNodeBuilder(ACTIONS);
    build({ ...input, nodes: [{ ...a, position: { x: 900, y: 900 } }, b, c] });
    build({ ...input, nodes: [b, c] });

    expect(build({ ...input, nodes: [b, c, toBaseNode(tableA, { x: 7, y: 8 })] })[2]?.position).toEqual({ x: 7, y: 8 });
    expect(build(input)[0]?.position).toEqual({ x: 0, y: 0 });
  });
});

describe('sameTableDrawing', () => {
  it('draws a table again only for its id, data or whether it can be joined', () => {
    const drawn = { id: 'a', data: createTableNodeBuilder(ACTIONS)(input)[0]!.data, isConnectable: true };
    expect(sameTableDrawing(drawn, { ...drawn })).toBe(true);
    expect(sameTableDrawing(drawn, { ...drawn, id: 'b' })).toBe(false);
    expect(sameTableDrawing(drawn, { ...drawn, data: { ...drawn.data } })).toBe(false);
    expect(sameTableDrawing(drawn, { ...drawn, isConnectable: false })).toBe(false);
  });
});
