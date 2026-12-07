/** Database ids are BigInt; the API exposes them as strings (JSON has no 64-bit integers). */
export function idToString(id: bigint): string {
  return id.toString();
}

/** Parses a path/body id. Returns null for anything that is not a positive integer string. */
export function parseId(value: string): bigint | null {
  return /^[1-9][0-9]{0,18}$/.test(value) ? BigInt(value) : null;
}
