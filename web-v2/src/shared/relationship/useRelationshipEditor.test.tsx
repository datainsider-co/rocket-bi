import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ReactFlowProvider, useStoreApi } from '@xyflow/react';
import { RelationshipInfo } from '@/core/relationship/RelationshipInfo';
import { RELATIONSHIP_JSON } from './relationship.fixtures';
import { TABLE_NODE_TYPE, TABLE_OUTLINE_NODE_TYPE } from './relationshipGraph.utils';
import { useRelationshipEditor } from './useRelationshipEditor';

const DATA = { info: new RelationshipInfo(RELATIONSHIP_JSON), columns: {} };

function setup() {
  return renderHook(() => ({ editor: useRelationshipEditor(DATA, { editable: true, allowTableEdit: true }), store: useStoreApi() }), {
    wrapper: ReactFlowProvider
  });
}

describe('useRelationshipEditor', () => {
  it('outlines the tables below 40% and brings them back, without counting as a change', () => {
    const { result } = setup();

    act(() => result.current.store.setState({ transform: [0, 0, 0.3] }));
    expect(result.current.editor.nodes.map(node => node.type)).toEqual(Array(3).fill(TABLE_OUTLINE_NODE_TYPE));

    act(() => result.current.store.setState({ transform: [0, 0, 0.4] }));
    expect(result.current.editor.nodes.map(node => node.type)).toEqual(Array(3).fill(TABLE_NODE_TYPE));
    expect(result.current.editor.dirty).toBe(false);
  });

  it.each([
    [1, 0.8],
    [0.3, 0.2]
  ])('keeps everything the canvas takes from zoom %d to %d, on the same side of 40%', (from, to) => {
    const { result, rerender } = setup();
    act(() => result.current.store.setState({ transform: [0, 0, from] }));
    const { nodes, edges, onNodesChange, isValidConnection, connect, removeConnection } = result.current.editor;

    act(() => result.current.store.setState({ transform: [0, 0, to] }));
    // The editors show the zoom, so they render this hook again on every step.
    rerender();

    const after = result.current.editor;
    expect(after.nodes).toBe(nodes);
    expect(after.edges).toBe(edges);
    expect(after.onNodesChange).toBe(onNodesChange);
    expect(after.isValidConnection).toBe(isValidConnection);
    expect(after.connect).toBe(connect);
    expect(after.removeConnection).toBe(removeConnection);
  });
});
