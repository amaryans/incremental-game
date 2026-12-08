// Hash of simulation state for determinism tests. Hashes the exact IEEE-754
// bytes (little-endian, fixed on every platform) so any drift shows up.

/** cyrb53-style 64-bit hash over bytes, as 16 hex chars. Integer ops only. */
export function hashBytes(bytes: Uint8Array): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (const b of bytes) {
    h1 = Math.imul(h1 ^ b, 2654435761);
    h2 = Math.imul(h2 ^ b, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

/** Hash of a list of doubles, written little-endian. */
export function hashFloat64(values: readonly number[] | Float64Array): string {
  const view = new DataView(new ArrayBuffer(values.length * 8));
  let i = 0;
  for (const v of values) view.setFloat64(8 * i++, v, true);
  return hashBytes(new Uint8Array(view.buffer));
}
