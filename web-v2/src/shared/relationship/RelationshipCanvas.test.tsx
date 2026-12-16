import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ReactFlowProvider, useStoreApi } from '@xyflow/react';
import type { ReactNode } from 'react';
import { RelationshipInfo } from '@/core/relationship/RelationshipInfo';
import { RelationshipCanvas } from './RelationshipCanvas';
import { RELATIONSHIP_JSON } from './relationship.fixtures';
import { viewTableId } from './relationship.utils';
import { useRelationshipEditor } from './useRelationshipEditor';

const INFO = new RelationshipInfo(RELATIONSHIP_JSON);
const ORDERS = viewTableId(INFO.views[1]!);
/** `order_id` is joined, `customer_id` is shown but not joined. */
const DATA = { info: INFO, columns: { [ORDERS]: ['order_id', 'customer_id'].map(name => ({ name, type: 'int64' })) } };

function Editor() {
  return <RelationshipCanvas graph={useRelationshipEditor(DATA, { editable: true, allowTableEdit: true })} editable />;
}

function Canvas({ children }: { children: ReactNode }) {
  return (
    <ReactFlowProvider>
      <Editor />
      {children}
    </ReactFlowProvider>
  );
}

/** jsdom gives nothing a size, and React Flow reads no handles from a table without one. */
function fakeSizes() {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(209);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(152);
  vi.stubGlobal('DOMMatrixReadOnly', class {
    m22 = 1;
  });
  vi.stubGlobal('ResizeObserver', function (callback: (entries: Partial<ResizeObserverEntry>[]) => void) {
    const observe = (target: Element) => queueMicrotask(() => callback([{ target, contentRect: target.getBoundingClientRect() }]));
    return { observe, unobserve: () => {}, disconnect: () => {} };
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('RelationshipCanvas', () => {
  it('can join every shown column of a table that came on screen zoomed out, once zoomed back in', async () => {
    fakeSizes();
    const { result: store } = renderHook(useStoreApi, { wrapper: Canvas });
    const show = (x: number, zoom: number) => act(async () => store.current.setState({ transform: [x, 0, zoom] }));
    const joinable = () => store.current.getState().nodeLookup.get(ORDERS)?.internals.handleBounds?.source?.map(handle => handle.id);

    await show(-5000, 1);
    await show(0, 0.3);
    expect(joinable()).toEqual(['order_id']);
    await show(0, 1);
    expect(joinable()).toEqual(['order_id', 'customer_id']);
  });
});
