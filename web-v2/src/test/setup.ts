import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

afterEach(() => cleanup());

// Pages rendered through the real routes load their lazy chunks on first use, which can take over the default 1 s of
// `findBy` / `waitFor` while the whole suite runs in parallel.
configure({ asyncUtilTimeout: 3000 });

// jsdom has no matchMedia; antd's responsive utilities need it.
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false
    }) as MediaQueryList;
}

// jsdom has no ResizeObserver; antd's overflow menus (Dropdown, Menu) need it.
if (!window.ResizeObserver) {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom has no DragEvent, so a dispatched drop has no clientX / clientY; a table dropped on the canvas would land at NaN.
if (!window.DragEvent) {
  window.DragEvent = class extends MouseEvent {} as typeof DragEvent;
}

// jsdom has no DOMMatrixReadOnly; React Flow reads the zoom from it to measure a node that changes type, like the tables
// of the relationship canvas at 40%. Any zoom will do: nothing has a size in jsdom, so React Flow drops what it measured.
if (!window.DOMMatrixReadOnly) {
  window.DOMMatrixReadOnly = class {
    m22 = 1;
  } as unknown as typeof DOMMatrixReadOnly;
}
