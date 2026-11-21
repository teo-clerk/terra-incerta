// A least-recently-used map whose cap is in bytes: decoded tiles range from 64 kB to 6 MB, so a count would mean
// nothing. Map iteration order is insertion order, so re-inserting on read keeps the oldest first.

export class ByteLru<V> {
  private readonly entries = new Map<string, { value: V; size: number }>();
  private total = 0;

  constructor(private readonly maxBytes: number, private readonly sizeOf: (v: V) => number) {}

  get bytes(): number { return this.total; }

  has(key: string): boolean { return this.entries.has(key); }

  get(key: string): V | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    this.entries.delete(key);
    this.entries.set(key, hit);
    return hit.value;
  }

  set(key: string, value: V): void {
    this.delete(key);
    const size = this.sizeOf(value);
    if (size > this.maxBytes) return;
    this.entries.set(key, { value, size });
    this.total += size;
    while (this.total > this.maxBytes) {
      const oldest = this.entries.keys().next().value as string;
      this.delete(oldest);
    }
  }

  delete(key: string): void {
    const hit = this.entries.get(key);
    if (!hit) return;
    this.entries.delete(key);
    this.total -= hit.size;
  }

  clear(): void {
    this.entries.clear();
    this.total = 0;
  }
}
