import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlow, ReactFlowProvider, type NodeTypes } from '@xyflow/react';
import { TableView } from '@/core/relationship/QueryView';
import { MIN_ZOOM } from './canvasZoom.utils';
import { makeConnection, type RelationshipTable } from './relationship.utils';
import { TABLE_NODE_TYPE, toBaseNodes } from './relationshipGraph.utils';
import { createTableNodeBuilder } from './tableNodes.utils';
import { TableNodeView } from './TableNodeView';

const col = (name: string) => ({ name, type: 'string' });
const tableA: RelationshipTable = {
  id: 'a',
  dbName: 'db',
  tblName: 'a',
  view: new TableView({ db_name: 'db', tbl_name: 'a' }),
  columns: [col('id'), col('name'), col('city')]
};
const aToB = makeConnection({ tableId: 'a', column: 'city' }, { tableId: 'b', column: 'id' });
const ACTIONS = { onToggleExpand: vi.fn<(tableId: string) => void>(), onRemove: vi.fn<(tableId: string) => void>() };
const nodeTypes: NodeTypes = { [TABLE_NODE_TYPE]: TableNodeView };
const ZOOMED_OUT = { x: 0, y: 0, zoom: 0.3 };

function setup(table: RelationshipTable) {
  const nodes = createTableNodeBuilder(ACTIONS)({
    nodes: toBaseNodes([table], {}),
    connections: { [aToB.key]: aToB },
    expanded: new Set(),
    outline: false
  });
  return render(
    <ReactFlowProvider>
      <ReactFlow nodes={nodes} nodeTypes={nodeTypes} minZoom={MIN_ZOOM} defaultViewport={ZOOMED_OUT} />
    </ReactFlowProvider>
  );
}

describe('TableOutlineView', () => {
  it('shows only the name, and a hidden row for each joined column', async () => {
    const { container } = setup(tableA);

    expect(await screen.findByText('a')).toBeInTheDocument();
    expect(screen.getByTestId('rf__node-a')).toHaveTextContent(/^a$/);
    expect(screen.queryByText('city')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actions of a' })).not.toBeInTheDocument();
    expect([...container.querySelectorAll('[data-handleid]')].map(h => h.getAttribute('data-handleid'))).toEqual(['city']);
  });

  it('is as tall as the detailed table, and keeps a joined column on its row', async () => {
    const { container } = setup(tableA);

    // `id` and `city` are shown at 100%, so `city` is the second row.
    expect((await screen.findByTestId('rf__node-a')).firstElementChild).toHaveStyle({ height: '152px' });
    expect(container.querySelector('[data-handleid="city"]')?.parentElement).toHaveStyle({ top: '114px' });
  });

  it('labels a table without a name or columns', async () => {
    setup({ ...tableA, tblName: '', columns: [] });

    expect(await screen.findByText('<<noname>>')).toBeInTheDocument();
  });
});
