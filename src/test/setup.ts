import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // The chosen persona persists in localStorage; every test starts from the default.
  if (typeof localStorage !== 'undefined') localStorage.clear();
});

// Server tests run in the Node environment, where there is no DOM to patch.
if (typeof HTMLElement !== 'undefined') {
  // Radix menus and dialogs use browser APIs that jsdom does not implement.
  if (!('ResizeObserver' in globalThis)) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  const proto = Element.prototype as unknown as Record<string, unknown>;
  proto['hasPointerCapture'] ??= () => false;
  proto['releasePointerCapture'] ??= () => undefined;
  proto['scrollIntoView'] ??= () => undefined;
}
