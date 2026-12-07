import { useEffect } from 'react';

/**
 * A drop-in replacement for the `react-style-singleton` package, which Radix
 * dialogs and menus use (through `react-remove-scroll`) to lock page scrolling.
 *
 * The original adds a `<style>` element, which the app's Content Security
 * Policy (`style-src 'self'`) blocks: the lock's CSS never applied and every
 * dialog logged a violation. This version puts the CSS in a constructable
 * stylesheet adopted by the document. That goes through the CSSOM, which CSP
 * does not restrict, so the policy stays strict and the styles apply.
 *
 * Vite aliases the package to this module (see `vite.config.ts`). It keeps the
 * package's exports and behaviour: the first `add` inserts the CSS, later ones
 * only count, and the last `remove` takes it out again.
 *
 * API and behaviour follow react-style-singleton by Anton Korzunov (MIT
 * licence, https://github.com/theKashey/react-style-singleton).
 */

export interface StyleSheetSingleton {
  add: (css: string) => void;
  remove: () => void;
}

interface Inserted {
  remove: () => void;
}

function canAdoptStyleSheets(): boolean {
  return (
    typeof document !== 'undefined' &&
    'adoptedStyleSheets' in Document.prototype &&
    typeof CSSStyleSheet !== 'undefined' &&
    'replaceSync' in CSSStyleSheet.prototype
  );
}

function insert(css: string): Inserted | null {
  if (typeof document === 'undefined') return null;

  if (canAdoptStyleSheets()) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return {
      remove: () => {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet);
      },
    };
  }

  // Older browsers: the package's own approach. Under the app's CSP this is
  // blocked, exactly as before; the scroll lock's event handlers still work.
  const tag = document.createElement('style');
  tag.append(css);
  document.head.append(tag);
  return {
    remove: () => {
      tag.remove();
    },
  };
}

export function stylesheetSingleton(): StyleSheetSingleton {
  let counter = 0;
  let inserted: Inserted | null = null;
  return {
    add: (css) => {
      if (counter === 0) inserted = insert(css);
      counter += 1;
    },
    remove: () => {
      counter -= 1;
      if (counter === 0 && inserted) {
        inserted.remove();
        inserted = null;
      }
    },
  };
}

export function styleHookSingleton(): (styles: string, isDynamic?: boolean) => void {
  const sheet = stylesheetSingleton();
  return (styles, isDynamic) => {
    // The package's rule: styles are added once per mount; a change of `styles`
    // does not re-add them (the singleton keeps the first version anyway).
    const rerunKey = Boolean(styles) && isDynamic === true;
    useEffect(() => {
      sheet.add(styles);
      return () => {
        sheet.remove();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- mirrors the replaced package
    }, [rerunKey]);
  };
}

export function styleSingleton() {
  const useStyle = styleHookSingleton();
  return function Sheet({ styles, dynamic }: { styles: string; dynamic?: boolean }) {
    useStyle(styles, dynamic);
    return null;
  };
}
