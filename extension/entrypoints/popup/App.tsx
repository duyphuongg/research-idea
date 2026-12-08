import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { call } from '@/lib/call';
import { loadSettings, saveSettings } from '@/lib/settings';
import type { ApiError, Result, StatusResponse, TrackedItem } from '@/lib/types';

export function App() {
  const [enabled, setEnabled] = useState(true);
  const [status, setStatus] = useState<Result<StatusResponse> | null>(null);
  const [tracked, setTracked] = useState<TrackedItem[]>([]);
  const [trackedError, setTrackedError] = useState<ApiError | null>(null);

  useEffect(() => {
    loadSettings().then((s) => setEnabled(s.enabled));
    call<StatusResponse>({ type: 'status' }).then(setStatus);
    call<TrackedItem[]>({ type: 'tracked' }).then((r) => (r.ok ? setTracked(r.data) : setTrackedError(r.error)));
  }, []);

  const toggle = async () => setEnabled((await saveSettings({ enabled: !enabled })).enabled);

  return (
    <div className="wrap">
      <h1>POD Radar cho Etsy</h1>
      <label><input type="checkbox" checked={enabled} onChange={toggle} /> Bật extension (tải lại trang Etsy để áp dụng)</label>
      {status == null ? <div className="muted">Đang kiểm tra…</div> : status.ok ? (
        <div className="ok">Đã kết nối Radar · quota Etsy còn {status.data.remaining_today ?? '—'}{status.data.quota_low ? ' (thấp)' : ''}</div>
      ) : status.error.kind === 'auth' ? (
        <div className="err">⚠ Chưa kết nối Radar{' '}
          <button onClick={() => browser.runtime.openOptionsPage()}>Mở Tùy chọn</button></div>
      ) : <div className="err">{status.error.message}</div>}
      <h2>Mới theo dõi</h2>
      {trackedError && trackedError.kind !== 'auth' && <div className="err">{trackedError.message}</div>}
      {!trackedError && tracked.length === 0 && <div className="muted">Chưa có listing nào.</div>}
      {tracked.map((t) => (
        <a key={t.listing_id} className="item" href={`https://www.etsy.com/listing/${t.listing_id}`} target="_blank" rel="noreferrer">
          {t.image_url && <img src={t.image_url} alt="" />}<span>{t.title}</span>
        </a>
      ))}
      <p><button onClick={() => browser.runtime.openOptionsPage()}>Tùy chọn</button></p>
    </div>
  );
}
