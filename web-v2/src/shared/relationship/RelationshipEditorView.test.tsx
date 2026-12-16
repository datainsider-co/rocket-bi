import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RelationshipEditorView } from './RelationshipEditorView';
import type { CanvasGraph } from './RelationshipCanvas';
import type { ZoomControls } from './ControlBarView';

const renders = vi.hoisted(() => ({ count: 0 }));

vi.mock('@xyflow/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@xyflow/react')>()),
  ReactFlow: () => {
    renders.count += 1;
    return null;
  }
}));

const GRAPH: CanvasGraph = {
  nodes: [],
  edges: [],
  onNodesChange: vi.fn<() => void>(),
  isValidConnection: vi.fn<() => boolean>(),
  connect: vi.fn<() => void>(),
  removeConnection: vi.fn<() => void>()
};
const zoomAt = (zoomLabel: string): ZoomControls => ({
  zoomLabel,
  onZoomIn: vi.fn<() => void>(),
  onZoomOut: vi.fn<() => void>(),
  onResetZoom: vi.fn<() => void>(),
  onFitContent: vi.fn<() => void>()
});
const ZOOM = zoomAt('100%');
const PROPS = {
  editable: true,
  fullscreen: { isFullscreen: false, onToggleFullscreen: vi.fn<() => void>() },
  edit: { dirty: false, saving: false, onSave: vi.fn<() => void>(), onDiscard: vi.fn<() => void>() }
};

describe('RelationshipEditorView', () => {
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
});
