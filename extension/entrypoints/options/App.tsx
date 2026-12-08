import { useEffect, useState } from 'react';
import { DEFAULT_RULES } from '@/lib/highlight';
import { call } from '@/lib/call';
import { loadSettings, saveSettings } from '@/lib/settings';
import type { Settings, StatusResponse } from '@/lib/types';
import { RuleEditor } from './RuleEditor';

export function App() {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { loadSettings().then((x) => setS({ ...x, rules: structuredClone(x.rules) })); }, []);
  if (!s) return null;

  const set = (patch: Partial<Settings>) => setS({ ...s, ...patch });
  const save = async () => { await saveSettings(s); setMsg({ ok: true, text: 'Đã lưu' }); };
  const test = async () => {
    await saveSettings(s);
    const r = await call<StatusResponse>({ type: 'status' });
    setMsg(r.ok ? { ok: true, text: `Kết nối được · quota Etsy còn ${r.data.remaining_today ?? '—'}` } : { ok: false, text: r.error.message });
  };
  const clearCache = async () => { const r = await call({ type: 'clearCache' });
    setMsg(r.ok ? { ok: true, text: 'Đã xoá bộ nhớ đệm' } : { ok: false, text: r.error.message }); };

  return (
    <div className="wrap" style={{ maxWidth: 640 }}>
      <h1>POD Radar cho Etsy: Tùy chọn</h1>
      <h2>Kết nối Radar</h2>
      <label>URL Radar<input type="url" value={s.radarUrl} onChange={(e) => set({ radarUrl: e.target.value })} /></label>
      <label>User<input type="text" value={s.user} onChange={(e) => set({ user: e.target.value })} /></label>
      <label>Mật khẩu<input type="password" value={s.password} onChange={(e) => set({ password: e.target.value })} /></label>
      <button onClick={test}>Kiểm tra kết nối</button>
      <h2>Hiển thị</h2>
      <label><input type="checkbox" checked={s.showCards} onChange={(e) => set({ showCards: e.target.checked })} /> Thanh số liệu trên từng listing</label>
      <label><input type="checkbox" checked={s.showPanel} onChange={(e) => set({ showPanel: e.target.checked })} /> Bảng bên phải ở trang listing / shop</label>
      <h2>Highlight</h2>
      <RuleEditor rules={s.rules} onChange={(rules) => set({ rules })} />
      <p><button onClick={() => set({ rules: structuredClone(DEFAULT_RULES) })}>Khôi phục bộ mặc định</button></p>
      <p>
        <button className="primary" onClick={save}>Lưu</button>{' '}
        <button onClick={clearCache}>Xoá bộ nhớ đệm</button>
      </p>
      {msg && <div className={msg.ok ? 'ok' : 'err'}>{msg.text}</div>}
    </div>
  );
}
