import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Batcher } from '../lib/batcher';

describe('Batcher', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('flushes after the delay, deduplicated', () => {
    const calls: string[][] = [];
    const b = new Batcher((ids) => calls.push(ids));
    b.add(['1', '2']);
    b.add(['2', '3']);
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(calls).toEqual([['1', '2', '3']]);
    b.add(['1']);
    vi.advanceTimersByTime(300);
    expect(calls).toHaveLength(1);
  });

  it('flushes immediately at max and forget allows a re-add', () => {
    const calls: string[][] = [];
    const b = new Batcher((ids) => calls.push(ids), 300, 2);
    b.add(['1', '2', '3']);
    expect(calls).toEqual([['1', '2']]);
    vi.advanceTimersByTime(300);
    expect(calls).toEqual([['1', '2'], ['3']]);
    b.forget(['1']);
    b.add(['1']);
    vi.advanceTimersByTime(300);
    expect(calls[2]).toEqual(['1']);
  });
});
