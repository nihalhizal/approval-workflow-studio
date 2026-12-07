import { afterEach, describe, expect, it, vi } from 'vitest';
import { stylesheetSingleton } from './styleSingleton';

const CSS = 'body[data-scroll-locked] { overflow: hidden; }';

describe('stylesheetSingleton', () => {
  afterEach(() => {
    document.head.querySelectorAll('style').forEach((tag) => {
      tag.remove();
    });
  });

  it('adopts one constructable stylesheet, kept until the last user leaves', () => {
    class FakeSheet {
      css = '';
      replaceSync(css: string) {
        this.css = css;
      }
    }
    let adopted: FakeSheet[] = [];
    vi.stubGlobal('CSSStyleSheet', FakeSheet);
    Object.defineProperty(Document.prototype, 'adoptedStyleSheets', {
      configurable: true,
      get: () => adopted,
      set: (sheets: FakeSheet[]) => {
        adopted = sheets;
      },
    });

    try {
      const sheet = stylesheetSingleton();
      sheet.add(CSS);
      sheet.add('ignored: the first styles win');
      expect(adopted.map((each) => each.css)).toEqual([CSS]);
      // No <style> element, which the Content Security Policy would block.
      expect(document.head.querySelector('style')).toBeNull();

      sheet.remove();
      expect(adopted).toHaveLength(1);
      sheet.remove();
      expect(adopted).toEqual([]);
    } finally {
      Reflect.deleteProperty(Document.prototype, 'adoptedStyleSheets');
    }
  });

  it('falls back to a <style> element where stylesheets cannot be adopted', () => {
    expect('adoptedStyleSheets' in Document.prototype).toBe(false);
    const sheet = stylesheetSingleton();
    sheet.add(CSS);
    sheet.add(CSS);
    expect(document.head.querySelectorAll('style')).toHaveLength(1);
    expect(document.head.querySelector('style')).toHaveTextContent(CSS);

    sheet.remove();
    sheet.remove();
    expect(document.head.querySelector('style')).toBeNull();
  });
});
