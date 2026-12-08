export const DASH = '—';

function oneDecimal(x: number): string {
  return String(Math.round(x * 10) / 10);
}

export function compact(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return DASH;
  const a = Math.abs(n);
  if (a >= 1_000_000) return oneDecimal(n / 1_000_000) + 'M';
  if (a >= 1_000) return oneDecimal(n / 1_000) + 'k';
  return String(Math.round(n));
}

export function signed(n: number | null | undefined): string {
  if (n == null) return DASH;
  return (n > 0 ? '+' : '') + compact(n);
}

export function perDay(n: number | null | undefined): string {
  if (n == null) return DASH;
  return (n >= 10 ? String(Math.round(n)) : oneDecimal(n)) + '/ngày';
}

export function ago(ms: number, now: number = Date.now()): string {
  const s = Math.max(0, now - ms) / 1000;
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  return `${Math.floor(s / 86400)} ngày trước`;
}
