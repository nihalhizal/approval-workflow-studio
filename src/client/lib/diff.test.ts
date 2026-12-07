import { describe, expect, it } from 'vitest';
import { diffWords, hasChanges, tokenize, type DiffOp } from './diff';

/** Rebuilds the old and new text from a diff: both must match the inputs exactly. */
function sides(ops: readonly DiffOp[]) {
  return {
    before: ops
      .filter((op) => op.type !== 'insert')
      .map((op) => op.text)
      .join(''),
    after: ops
      .filter((op) => op.type !== 'delete')
      .map((op) => op.text)
      .join(''),
  };
}

describe('diffWords', () => {
  it('reports no change for equal texts', () => {
    const ops = diffWords('Book a desk.\n\nRelease it.', 'Book a desk.\n\nRelease it.');
    expect(ops).toEqual([{ type: 'equal', text: 'Book a desk.\n\nRelease it.' }]);
    expect(hasChanges(ops)).toBe(false);
  });

  it('finds a replaced word in the middle', () => {
    expect(diffWords('Book a desk one day ahead.', 'Book a desk two days ahead.')).toEqual([
      { type: 'equal', text: 'Book a desk ' },
      { type: 'delete', text: 'one day' },
      { type: 'insert', text: 'two days' },
      { type: 'equal', text: ' ahead.' },
    ]);
  });

  it('marks only the inserted words when a sentence grows', () => {
    expect(
      diffWords('Attach a receipt for every item.', 'Attach a receipt for every item over 10 EUR.'),
    ).toEqual([
      { type: 'equal', text: 'Attach a receipt for every item' },
      { type: 'insert', text: ' over 10 EUR' },
      { type: 'equal', text: '.' },
    ]);
  });

  it('finds pure insertions and deletions', () => {
    expect(diffWords('a c', 'a b c')).toEqual([
      { type: 'equal', text: 'a ' },
      { type: 'insert', text: 'b ' },
      { type: 'equal', text: 'c' },
    ]);
    expect(diffWords('a b c', 'a c')).toEqual([
      { type: 'equal', text: 'a ' },
      { type: 'delete', text: 'b ' },
      { type: 'equal', text: 'c' },
    ]);
  });

  it('handles empty texts on either side', () => {
    expect(diffWords('', 'New text')).toEqual([{ type: 'insert', text: 'New text' }]);
    expect(diffWords('Old text', '')).toEqual([{ type: 'delete', text: 'Old text' }]);
    expect(diffWords('', '')).toEqual([]);
  });

  it('keeps line breaks as part of the text', () => {
    const ops = diffWords('First.\n\nSecond.', 'First.\n\nSecond, changed.\n\nThird.');
    expect(sides(ops)).toEqual({
      before: 'First.\n\nSecond.',
      after: 'First.\n\nSecond, changed.\n\nThird.',
    });
  });

  it('always reconstructs both texts, for many random edits', () => {
    // A small deterministic generator, so a failure can be reproduced.
    let seed = 42;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const words = ['alpha', 'beta', 'gamma', 'delta', 'the', 'a', '\n\n', 'policy'];
    const text = (length: number) =>
      Array.from({ length }, () => words[Math.floor(random() * words.length)]).join(' ');

    for (let run = 0; run < 200; run += 1) {
      const before = text(Math.floor(random() * 40));
      const after = text(Math.floor(random() * 40));
      expect(sides(diffWords(before, after))).toEqual({ before, after });
    }
  });

  it('finds a minimal edit: one changed word in a long text is one change', () => {
    const base = Array.from({ length: 2000 }, (_, i) => `w${i}`).join(' ');
    const changed = base.replace('w1000', 'changed');
    const ops = diffWords(base, changed);
    expect(ops.filter((op) => op.type !== 'equal')).toEqual([
      { type: 'delete', text: 'w1000' },
      { type: 'insert', text: 'changed' },
    ]);
  });

  it('falls back to remove-all, add-all when texts differ too much', () => {
    const ops = diffWords('a b c d e', 'v w x y z', 2);
    expect(ops).toEqual([
      { type: 'delete', text: 'a b c d e' },
      { type: 'insert', text: 'v w x y z' },
    ]);
  });
});

describe('tokenize', () => {
  it('splits into words and the whitespace between them', () => {
    expect(tokenize('a  b\nc')).toEqual(['a', '  ', 'b', '\n', 'c']);
  });

  it('keeps punctuation apart from words, including non-English letters', () => {
    expect(tokenize('Marín: 500 EUR; item.')).toEqual([
      'Marín',
      ':',
      ' ',
      '500',
      ' ',
      'EUR',
      ';',
      ' ',
      'item',
      '.',
    ]);
  });
});
