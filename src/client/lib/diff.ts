/**
 * Word-level text diff for comparing document revisions.
 *
 * Myers' O(ND) algorithm ("An O(ND) Difference Algorithm and Its Variations",
 * 1986) on tokens of words, whitespace and punctuation, so the result reads as text and
 * keeps line breaks. It is fast when two revisions are similar, which is the
 * usual case; when they differ in more than `maxEdits` tokens the result
 * falls back to "everything removed, everything added" instead of using
 * time and memory on a diff nobody could read.
 */

export type DiffOp = { type: 'equal' | 'insert' | 'delete'; text: string };

const DEFAULT_MAX_EDITS = 1000;

/**
 * Words, runs of whitespace and runs of punctuation, each as its own token, so
 * "item." → "item over 10 EUR." marks only the inserted words.
 */
export function tokenize(text: string): string[] {
  return text.split(/(\s+|[^\p{L}\p{N}\s]+)/u).filter((token) => token !== '');
}

export function diffWords(before: string, after: string, maxEdits = DEFAULT_MAX_EDITS): DiffOp[] {
  const a = tokenize(before);
  const b = tokenize(after);

  // Common prefix and suffix need no search, and most edits are local.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }

  const middleA = a.slice(start, endA);
  const middleB = b.slice(start, endB);
  const middle = myers(middleA, middleB, maxEdits) ?? [
    ...middleA.map((text) => ({ type: 'delete' as const, text })),
    ...middleB.map((text) => ({ type: 'insert' as const, text })),
  ];

  return merge([
    ...a.slice(0, start).map((text) => ({ type: 'equal' as const, text })),
    ...middle,
    ...a.slice(endA).map((text) => ({ type: 'equal' as const, text })),
  ]);
}

/** Whether a diff contains any change. */
export function hasChanges(ops: readonly DiffOp[]): boolean {
  return ops.some((op) => op.type !== 'equal');
}

/** The shortest edit script from `a` to `b`, or null if it needs more than `maxEdits` edits. */
function myers(a: readonly string[], b: readonly string[], maxEdits: number): DiffOp[] | null {
  const n = a.length;
  const m = b.length;
  const max = Math.min(n + m, maxEdits);
  const offset = max + 1;
  // v[offset + k]: the furthest x reached on diagonal k (where k = x - y).
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];

  for (let d = 0; d <= max; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && at(v, offset + k - 1) < at(v, offset + k + 1));
      let x = down ? at(v, offset + k + 1) : at(v, offset + k - 1) + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, a, b, offset);
    }
  }
  return null;
}

function backtrack(
  trace: readonly Int32Array[],
  a: readonly string[],
  b: readonly string[],
  offset: number,
): DiffOp[] {
  const ops: DiffOp[] = [];
  let x = a.length;
  let y = b.length;
  for (let d = trace.length - 1; d >= 0; d -= 1) {
    const v = trace[d];
    if (v === undefined) break;
    const k = x - y;
    const down = k === -d || (k !== d && at(v, offset + k - 1) < at(v, offset + k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = at(v, offset + prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push({ type: 'equal', text: a[x - 1] ?? '' });
      x -= 1;
      y -= 1;
    }
    if (d > 0) {
      if (x === prevX) ops.push({ type: 'insert', text: b[y - 1] ?? '' });
      else ops.push({ type: 'delete', text: a[x - 1] ?? '' });
    }
    x = prevX;
    y = prevY;
  }
  return ops.reverse();
}

function at(v: Int32Array, index: number): number {
  return v[index] ?? 0;
}

/**
 * Joins neighbouring operations of one type, and lets whitespace between two
 * changes join them, so "a b c" → "x y z" reads as one replacement.
 */
function merge(ops: readonly DiffOp[]): DiffOp[] {
  const absorbed: DiffOp[] = [];
  ops.forEach((op, index) => {
    const previous = ops[index - 1];
    const next = ops[index + 1];
    const isBridge =
      op.type === 'equal' &&
      op.text.trim() === '' &&
      previous !== undefined &&
      next !== undefined &&
      previous.type !== 'equal' &&
      next.type !== 'equal';
    if (isBridge) {
      // The same whitespace is both removed and added: the change reads as one piece.
      absorbed.push({ type: 'delete', text: op.text }, { type: 'insert', text: op.text });
    } else {
      absorbed.push(op);
    }
  });

  // Within a run of changes, show all removed text first, then all added text.
  const result: DiffOp[] = [];
  let deleted = '';
  let inserted = '';
  const flush = () => {
    if (deleted) result.push({ type: 'delete', text: deleted });
    if (inserted) result.push({ type: 'insert', text: inserted });
    deleted = '';
    inserted = '';
  };
  for (const op of absorbed) {
    if (op.type === 'delete') deleted += op.text;
    else if (op.type === 'insert') inserted += op.text;
    else {
      flush();
      const last = result.at(-1);
      if (last?.type === 'equal') last.text += op.text;
      else result.push({ ...op });
    }
  }
  flush();
  return result;
}
