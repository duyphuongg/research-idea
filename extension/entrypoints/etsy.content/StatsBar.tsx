import { useEffect } from 'react';
import { matchingRules } from '@/lib/highlight';
import { ago, compact, perDay, signed } from '@/lib/format';
import { send } from '@/lib/messages';
import { store, useStore } from './store';

export function StatsBar({ id, card }: { id: string; card: HTMLElement }) {
  const l = useStore(() => store.get(id));
  const error = useStore(() => store.error);
  const quotaLow = useStore(() => store.quotaLow);
  const liveError = useStore(() => store.liveError);
  const staleAt = useStore(() => store.staleAt);
  const rules = useStore(() => store.settings.rules);
  const matched = l ? matchingRules(l, rules) : [];

  useEffect(() => {
    card.style.outline = matched.length ? `3px solid ${matched[0]?.color}` : '';
    card.style.outlineOffset = matched.length ? '2px' : '';
    return () => { card.style.outline = ''; card.style.outlineOffset = ''; };
  }, [card, matched.map((r) => r.id).join(',')]);

  const swallow = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); };
  if (!l) {
    if (error?.kind === 'auth') {
      const openOptions = (e: React.MouseEvent) => { swallow(e); void send({ type: 'openOptions' }).catch(() => {}); };
      return (
        <div className="bar warn" onClick={swallow}>
          ⚠ Chưa kết nối Radar (<a href="#" onClick={openOptions}>mở Tùy chọn</a>)
        </div>
      );
    }
    const msg = error?.kind === 'offline' ? '⚠ Không kết nối được Radar'
      : error?.kind === 'quota' ? 'Hết quota Etsy hôm nay'
      : error ? '⚠ Lỗi tải dữ liệu' : '…';
    return <div className="bar muted" onClick={swallow}>{msg}</div>;
  }
  if (l.source === null) {
    return <div className="bar muted" onClick={swallow}>{quotaLow ? 'Hết quota Etsy hôm nay' : liveError ? `⚠ Etsy: ${liveError}` : 'Radar: không có số liệu'}</div>;
  }
  const open = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); store.openPanel(id); };
  return (
    <div className="bar" onClick={open} title="Mở bảng chi tiết">
      {matched.map((r) => <span key={r.id} className="rule" style={{ background: r.color }}>{r.name}</span>)}
      <span>{l.tracked && <span className="dot" />}👁 {compact(l.views)}</span>
      <span>{perDay(l.views_per_day)}</span>
      <span>❤ {compact(l.favorites)}</span>
      <span>🕒 {l.age_days == null ? '—' : `${l.age_days} ngày`}</span>
      <span>Δ7n {signed(l.d7_views)}</span>
      {l.shop?.sold_per_day_7d != null && <span>🏪 ~{l.shop.sold_per_day_7d} bán/ngày (ước tính)</span>}
      {staleAt != null && <span className="muted">· cập nhật {ago(staleAt)}</span>}
    </div>
  );
}
