import { useEffect } from 'react';
import { matchingRules } from '@/lib/highlight';
import { compact, perDay, signed } from '@/lib/format';
import { store, useStore } from './store';

export function StatsBar({ id, card }: { id: string; card: HTMLElement }) {
  const l = useStore(() => store.get(id));
  const error = useStore(() => store.error);
  const rules = useStore(() => store.settings.rules);
  const matched = l ? matchingRules(l, rules) : [];

  useEffect(() => {
    card.style.outline = matched.length ? `3px solid ${matched[0]?.color}` : '';
    card.style.outlineOffset = matched.length ? '2px' : '';
  }, [card, matched.map((r) => r.id).join(',')]);

  if (!l) {
    if (error?.kind === 'auth') return <div className="bar warn">⚠ Chưa kết nối Radar (mở Tùy chọn)</div>;
    return <div className="bar muted">…</div>;
  }
  if (l.source === null) return <div className="bar muted">Radar: không có số liệu</div>;
  const open = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); store.openPanel(id); };
  return (
    <div className="bar" onClick={open} title="Mở bảng chi tiết">
      {matched.map((r) => <span key={r.id} className="rule" style={{ background: r.color }}>{r.name}</span>)}
      <span>{l.tracked && <span className="dot" />}👁 {compact(l.views)}</span>
      <span>{perDay(l.views_per_day)}</span>
      <span>❤ {compact(l.favorites)}</span>
      <span>🕒 {l.age_days == null ? '—' : `${l.age_days} ngày`}</span>
      {l.d7_views != null && <span>Δ7n {signed(l.d7_views)}</span>}
      {l.shop?.sold_per_day_7d != null && <span>🏪 ~{l.shop.sold_per_day_7d} bán/ngày (ước tính)</span>}
    </div>
  );
}
