import { useEffect, useState } from 'react';
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import { listingImageUrls, readBadges } from '@/lib/etsy-dom';
import { compact, perDay, signed } from '@/lib/format';
import type { ApiError, HistoryPoint, ListingsResponse } from '@/lib/types';
import { call } from './call';
import { store, useStore } from './store';

export function ListingPanel({ id, onListingPage }: { id: string; onListingPage: boolean }) {
  const l = useStore(() => store.get(id));
  const radarUrl = useStore(() => store.settings.radarUrl);
  const liveError = useStore(() => store.liveError);
  const [history, setHistory] = useState<HistoryPoint[] | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fetchError, setFetchError] = useState<ApiError | null>(null);

  useEffect(() => {
    let alive = true;
    setHistory(null);
    setHistoryFailed(false);
    setMsg(null);
    setCopied(null);
    setFetchError(null);
    if (!store.get(id)) {
      void call<ListingsResponse>({ type: 'listings', ids: [id] }).then((r) => {
        if (!alive) return;
        if (r.ok) {
          store.setError(null);
          store.setQuotaLow(r.data.quota_low);
          store.setLiveError(r.data.live_error);
          store.setStaleAt(r.stale ? r.cachedAt ?? null : null);
          store.setMany(r.data.listings);
        } else {
          store.setError(r.error);
          setFetchError(r.error);
        }
      });
    }
    void call<HistoryPoint[]>({ type: 'history', id }).then((r) => {
      if (!alive) return;
      setHistoryFailed(!r.ok);
      setHistory(r.ok ? r.data : []);
    });
    return () => { alive = false; };
  }, [id]);

  if (!l) {
    if (fetchError && fetchError.kind !== 'auth') {
      return (
        <div className="note error">
          {fetchError.kind === 'offline' ? '⚠ Không kết nối được Radar' : fetchError.message || '⚠ Lỗi tải dữ liệu'}
        </div>
      );
    }
    return <div className="note">{fetchError ? '' : 'Đang tải…'}</div>;
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 1200);
    } catch {
      setMsg('Không copy được vào clipboard');
    }
  };

  const toggleTrack = async () => {
    setBusy(true);
    setMsg(null);
    const r = await call<{ tracked: boolean }>({ type: 'track', kind: 'listings', id, on: !l.tracked });
    setBusy(false);
    if (r.ok) store.patch(id, { tracked: r.data.tracked });
    else setMsg(r.error.message);
  };

  const downloadZip = async () => {
    setBusy(true);
    setMsg(null);
    const r = await call<string>({ type: 'zip', urls: listingImageUrls(document) });
    setBusy(false);
    if (!r.ok) return setMsg(r.error.message);
    const bytes = Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `listing-${id}-images.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const cart = onListingPage ? document.querySelector('#listing-page-cart') : null;
  const badges = cart ? readBadges(cart) : null;
  const badgeLabels = badges
    ? [
        badges.bestseller && 'Bestseller',
        badges.popularNow && 'Đang phổ biến',
        badges.etsyPick && 'Etsy’s Pick',
        badges.freeShipping && 'Miễn phí vận chuyển',
      ].filter((b): b is string => !!b)
    : [];

  return (
    <div>
      <h3>{l.title ?? `Listing ${id}`}</h3>
      {badgeLabels.length > 0 && (
        <div className="row">{badgeLabels.map((b) => <span key={b} className="tag">{b}</span>)}</div>
      )}
      <div className="grid">
        <div><div className="k">Views</div><div className="v">{compact(l.views)}</div></div>
        <div><div className="k">Views/ngày (TB)</div><div className="v">{perDay(l.views_per_day)}</div></div>
        <div><div className="k">Favorites</div><div className="v">{compact(l.favorites)}</div></div>
        <div><div className="k">Tuổi</div><div className="v">{l.age_days == null ? '—' : `${l.age_days} ngày`}</div></div>
        <div><div className="k">Δ views 1 / 7 ngày</div><div className="v">{signed(l.d1_views)} / {signed(l.d7_views)}</div></div>
        <div><div className="k">Δ fav 1 / 7 ngày</div><div className="v">{signed(l.d1_favorites)} / {signed(l.d7_favorites)}</div></div>
        <div><div className="k">Giá</div><div className="v">{l.price == null ? '—' : `${l.price} ${l.currency ?? ''}`}</div></div>
        <div><div className="k">Shop bán/ngày (ước tính)</div><div className="v">{perDay(l.shop?.sold_per_day_7d)}</div></div>
      </div>
      {history && history.length > 1 && (
        <LineChart width={312} height={140} data={history}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fontSize: 10 }} />
          <YAxis yAxisId="v" tick={{ fontSize: 10 }} width={40} />
          <YAxis yAxisId="f" orientation="right" tick={{ fontSize: 10 }} width={30} />
          <Tooltip />
          <Line yAxisId="v" dataKey="views" name="Views" stroke="#1c7ed6" dot={false} />
          <Line yAxisId="f" dataKey="favorites" name="Favorites" stroke="#e8590c" dot={false} />
        </LineChart>
      )}
      {history && history.length <= 1 && (
        <div className="note">
          {historyFailed
            ? 'Không tải được lịch sử.'
            : 'Chưa có lịch sử. Bấm Theo dõi để Radar ghi lại hằng ngày.'}
        </div>
      )}
      <div className="row">
        {l.tags.map((t) => (
          <span key={t} className={`tag ${copied === t ? 'copied' : ''}`} onClick={() => copy(t)}>{t}</span>
        ))}
      </div>
      <div className="row">
        {l.tags.length > 0 && <button onClick={() => copy(l.tags.join(', '))}>Copy tất cả tags</button>}
        <button className="primary" disabled={busy} onClick={toggleTrack}>{l.tracked ? 'Bỏ theo dõi' : 'Theo dõi'}</button>
        {onListingPage && <button disabled={busy} onClick={downloadZip}>Tải ảnh (.zip)</button>}
        {l.shop?.id != null && (
          <a href={`${radarUrl.replace(/\/+$/, '')}/shops/${l.shop.id}`} target="_blank" rel="noreferrer">
            <button>Shop trong Radar</button>
          </a>
        )}
      </div>
      {msg && <div className="note error">{msg}</div>}
      {l.source === null && liveError && <div className="note error">⚠ Etsy: {liveError}</div>}
      <div className="note">
        Nguồn: {l.source === 'db' ? 'Radar' : l.source === 'cache' ? 'Etsy (bộ nhớ đệm)' : l.source === 'live' ? 'Etsy (trực tiếp)' : 'không có số liệu'}.
        Không có số bán theo listing (Etsy không cung cấp).
      </div>
    </div>
  );
}
