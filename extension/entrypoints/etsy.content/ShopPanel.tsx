import { useEffect, useState } from 'react';
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import { ago, compact, perDay } from '@/lib/format';
import type { ApiError, ShopDetail } from '@/lib/types';
import { call, OptionsLink } from './call';
import { store, useStore } from './store';

export function ShopPanel({ name }: { name: string }) {
  const radarUrl = useStore(() => store.settings.radarUrl);
  const [shop, setShop] = useState<ShopDetail | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cachedAt, setCachedAt] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    setShop(null);
    setError(null);
    setMsg(null);
    setCachedAt(null);
    void call<ShopDetail>({ type: 'shop', name }).then((r) => {
      if (!alive) return;
      if (r.ok) {
        setShop(r.data);
        setCachedAt(r.stale ? r.cachedAt ?? null : null);
      } else setError(r.error);
    });
    return () => { alive = false; };
  }, [name]);

  if (error) {
    return error.kind === 'auth'
      ? <div className="note error">⚠ Chưa kết nối Radar (<OptionsLink />)</div>
      : <div className="note error">{error.message}</div>;
  }
  if (!shop) return <div className="note">Đang tải…</div>;

  const toggle = async () => {
    setBusy(true);
    setMsg(null);
    const r = await call<{ tracked: boolean }>({ type: 'track', kind: 'shops', id: String(shop.id), on: !shop.tracked, name: shop.name });
    setBusy(false);
    if (r.ok) setShop({ ...shop, tracked: r.data.tracked });
    else setMsg(r.error.message);
  };

  return (
    <div>
      <h3>🏪 {shop.name}</h3>
      <div className="grid">
        <div><div className="k">Tổng đã bán</div><div className="v">{compact(shop.sold_count)}</div></div>
        <div><div className="k">Bán/ngày 7 ngày (ước tính)</div><div className="v">{perDay(shop.sold_per_day_7d)}</div></div>
      </div>
      {shop.history.length > 1 ? (
        <LineChart width={312} height={140} data={shop.history}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fontSize: 10 }} />
          <YAxis tick={{ fontSize: 10 }} width={48} domain={['dataMin', 'dataMax']} />
          <Tooltip />
          <Line dataKey="sold_count" name="Đã bán" stroke="#2f9e44" dot={false} />
        </LineChart>
      ) : (
        <div className="note">Chưa có lịch sử. Bấm Theo dõi shop để Radar ghi lại hằng ngày.</div>
      )}
      <div className="row">
        <button className="primary" disabled={busy} onClick={toggle}>{shop.tracked ? 'Bỏ theo dõi shop' : 'Theo dõi shop'}</button>
        {shop.source === 'db' && (
          <a href={`${radarUrl.replace(/\/+$/, '')}/shops/${shop.id}`} target="_blank" rel="noreferrer">
            <button>Mở trong Radar</button>
          </a>
        )}
      </div>
      {cachedAt != null && <div className="note">Mất kết nối Radar: số liệu cập nhật {ago(cachedAt)}.</div>}
      {msg && <div className="note error">{msg}</div>}
      {shop.quota_low && <div className="note">Hết quota Etsy hôm nay: chỉ hiện số liệu đã có.</div>}
    </div>
  );
}
