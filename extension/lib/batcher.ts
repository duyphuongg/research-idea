export class Batcher {
  private pending: string[] = [];
  private seen = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private flushFn: (ids: string[]) => void, private delayMs = 300, private max = 100) {}

  add(ids: string[]): void {
    for (const id of ids) {
      if (this.seen.has(id)) continue;
      this.seen.add(id);
      this.pending.push(id);
      if (this.pending.length >= this.max) this.flush();
    }
    if (this.pending.length && this.timer === null) this.timer = setTimeout(() => this.flush(), this.delayMs);
  }

  forget(ids: string[]): void {
    for (const id of ids) this.seen.delete(id);
  }

  private flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    while (this.pending.length) this.flushFn(this.pending.splice(0, this.max));
  }
}
