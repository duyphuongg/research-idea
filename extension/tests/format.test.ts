import { describe, expect, it } from 'vitest';
import { DASH, ago, compact, perDay, signed } from '../lib/format';

describe('format', () => {
  it('compact', () => {
    expect(compact(null)).toBe(DASH);
    expect(compact(undefined)).toBe(DASH);
    expect(compact(0)).toBe('0');
    expect(compact(999)).toBe('999');
    expect(compact(12_345)).toBe('12.3k');
    expect(compact(2_000_000)).toBe('2M');
  });
  it('signed', () => {
    expect(signed(null)).toBe(DASH);
    expect(signed(1200)).toBe('+1.2k');
    expect(signed(-5)).toBe('-5');
    expect(signed(0)).toBe('0');
  });
  it('perDay', () => {
    expect(perDay(null)).toBe(DASH);
    expect(perDay(85.4)).toBe('85/ngày');
    expect(perDay(2.345)).toBe('2.3/ngày');
  });
  it('ago', () => {
    const now = 1_000_000_000;
    expect(ago(now - 30_000, now)).toBe('vừa xong');
    expect(ago(now - 5 * 60_000, now)).toBe('5 phút trước');
    expect(ago(now - 3 * 3_600_000, now)).toBe('3 giờ trước');
    expect(ago(now - 2 * 86_400_000, now)).toBe('2 ngày trước');
  });
});
