/**
 * Deterministic JSON: object keys sorted, no whitespace. Two values that are
 * equal as data always serialize to the same string, which is what a hash
 * over the data needs. `JSON.stringify` alone depends on key insertion order.
 *
 * Only JSON data is accepted. `undefined`, functions, symbols, bigints,
 * non-finite numbers and non-plain objects (dates, maps, class instances) throw instead of
 * being silently dropped or converted, so a hash never covers less than the caller meant.
 */
export function canonicalJson(value: unknown): string {
  return serialize(value, '$');
}

function serialize(value: unknown, path: string): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isFinite(value)) throw new TypeError(`Non-finite number at ${path}`);
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) {
        return `[${value.map((item, index) => serialize(item, `${path}[${index}]`)).join(',')}]`;
      }
      const prototype: unknown = Object.getPrototypeOf(value);
      if (prototype !== Object.prototype && prototype !== null) {
        throw new TypeError(`Unsupported object at ${path}`);
      }
      const record = value as Record<string, unknown>;
      const members = Object.keys(record)
        .sort()
        .map((key) => `${JSON.stringify(key)}:${serialize(record[key], `${path}.${key}`)}`);
      return `{${members.join(',')}}`;
    }
    default:
      throw new TypeError(`Unsupported ${typeof value} at ${path}`);
  }
}
