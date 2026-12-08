/** Returns `value`, or throws if it is undefined (an internal invariant broke). */
export function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Internal error: missing ${what}`);
  return value;
}
