import { useStore } from '@xyflow/react';
import { isOutlineZoom } from './canvasZoom.utils';

/**
 * Whether the canvas is zoomed out so far that tables are outlines. Not the zoom itself, so it renders its caller only
 * when the zoom crosses `OUTLINE_ZOOM`, not on every step. Must be used inside `ReactFlowProvider`.
 */
export function useZoomedOut(): boolean {
  return useStore(state => isOutlineZoom(state.transform[2]));
}
