"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ApiError, api, type AppSettings, type ScanRun, type Seed } from "@/lib/api";
import { Button, Card, Checkbox, InkDot, Notice, PageHeader, Section, Select, StatusBadge } from "@/components/ui";
import { sourceInk, sourceLabel } from "@/lib/sources";
import { formatInt, parseUtc, timeAgo } from "@/lib/format";

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// P5 table pieces: header row on paper, 12px medium gray labels; 14px rows with a light hover.
const TH = "px-3 py-2 text-xs font-medium text-ink-2";
const TD = "px-3 py-2.5";
const ROW = "hover:bg-paper/50";

/** "Configured" pill: green tint when the API key is set, gray otherwise. */
function ConfiguredPill({ configured }: { configured: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium leading-4 ${
        configured ? "border-go/40 bg-go/10 text-ink" : "border-rule bg-paper text-ink-2"
      }`}
      title={configured ? undefined : "Thêm API key vào backend/.env"}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${configured ? "bg-go" : "bg-ink-2/60"}`} />
      {configured ? "Đã cấu hình" : "Chưa cấu hình"}
    </span>
  );
}

/** Last run of a source from the loaded scan history: badge + age, or — when it is not in the list. */
function LastRun({ run }: { run: ScanRun | undefined }) {
  if (!run) return <span className="text-ink-2">—</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <StatusBadge kind="scan" status={run.status} />
      <span className="text-xs text-ink-2" title={parseUtc(run.started_at).toLocaleString()}>
        {timeAgo(run.started_at)}
      </span>
    </span>
  );
}

export default function SettingsPage() {
  const [seeds, setSeeds] = useState<Seed[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [scans, setScans] = useState<ScanRun[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const loadSeeds = useCallback(() => api.listSeeds().then(setSeeds), []);
  const loadScans = useCallback(() => api.listScans(20).then(setScans), []);

  useEffect(() => {
    Promise.all([loadSeeds(), api.getSettings().then(setSettings), loadScans()]).catch((err) =>
      setMessage(`Không kết nối được backend: ${errorText(err)}`),
    );
  }, [loadSeeds, loadScans]);

  const anyRunning = scans.some((s) => s.status === "running");
  useEffect(() => {
    if (!anyRunning) return;
    const timer = setInterval(() => loadScans().catch(() => {}), 3000);
    return () => clearInterval(timer);
  }, [anyRunning, loadScans]);

  async function removeSeed(id: number) {
    try {
      await api.deleteSeed(id);
      await loadSeeds();
    } catch (err) {
      setMessage(errorText(err));
    }
  }

  async function saveSettings(body: Parameters<typeof api.updateSettings>[0]) {
    try {
      setSettings(await api.updateSettings(body));
    } catch (err) {
      setMessage(errorText(err));
    }
  }

  async function scanNow() {
    try {
      const res = await api.startScan();
      setMessage(`Đã bắt đầu quét: ${res.sources.join(", ")}`);
      await loadScans();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setMessage("Đang có lần quét chạy, vui lòng chờ.");
      else if (err instanceof ApiError && err.status === 400) setMessage("Không có nguồn nào đang bật và đã cấu hình API key.");
      else setMessage(errorText(err));
    }
  }

  // Scans come newest first, so the first match is the source's latest run.
  const lastRun = (source: string) => scans.find((s) => s.source === source);
  const latest = scans[0];

  return (
    <div>
      <PageHeader
        title="Cài đặt"
        description="Nguồn dữ liệu, lịch quét và từ khoá trong Watchlist."
        meta={latest && <>Lần quét gần nhất {timeAgo(latest.started_at)}</>}
      />
      {message && <Notice className="mb-5">{message}</Notice>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <Section title="Nguồn dữ liệu" aside={settings && <span>{settings.connectors.filter((c) => c.enabled).length}/{settings.connectors.length} nguồn đang bật</span>}>
            <Card padded={false} className="overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead className="bg-paper/60">
                  <tr className="border-b border-rule">
                    <th className={TH}>Nguồn</th>
                    <th className={`${TH} max-md:hidden`}>Cấu hình</th>
                    <th className={`${TH} max-md:hidden`}>Lần quét gần nhất</th>
                    <th className={`${TH} w-16 text-right`}>Bật</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {!settings && (
                    <tr>
                      <td colSpan={4} className={`${TD} text-ink-2`}>
                        <span className="block h-4 w-40 animate-pulse rounded bg-rule/40" aria-label="Đang tải" />
                      </td>
                    </tr>
                  )}
                  {settings?.connectors.map((c) => (
                    <tr key={c.name} className={ROW}>
                      <td className={TD}>
                        <span className="inline-flex items-center gap-2 font-semibold text-ink">
                          <InkDot ink={sourceInk(c.name)} size={8} />
                          {sourceLabel(c.name)}
                        </span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-2 md:hidden">
                          <ConfiguredPill configured={c.configured} />
                          <LastRun run={lastRun(c.name)} />
                        </span>
                      </td>
                      <td className={`${TD} max-md:hidden`}>
                        <ConfiguredPill configured={c.configured} />
                      </td>
                      <td className={`${TD} max-md:hidden`}>
                        <LastRun run={lastRun(c.name)} />
                      </td>
                      <td className={`${TD} text-right`}>
                        <Checkbox
                          label={<span className="sr-only">Bật {sourceLabel(c.name)}</span>}
                          className="justify-end"
                          checked={c.enabled}
                          onChange={(e) => saveSettings({ connectors_enabled: { [c.name]: e.target.checked } })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <p className="text-xs text-ink-2">Nguồn chưa cấu hình cần API key trong backend/.env; bật mà chưa cấu hình thì lần quét bỏ qua nguồn đó.</p>
          </Section>

          <Section title="Lịch sử quét" aside={<span>20 lần gần nhất</span>}>
            <Card padded={false} className="overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead className="bg-paper/60">
                  <tr className="border-b border-rule">
                    <th className={TH}>Nguồn</th>
                    <th className={`${TH} max-md:text-right`}>Trạng thái</th>
                    <th className={`${TH} max-md:hidden`}>Bắt đầu</th>
                    <th className={`${TH} text-right max-md:hidden`}>Bản ghi</th>
                    <th className={`${TH} max-md:hidden`}>Lỗi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {scans.length === 0 && (
                    <tr>
                      <td colSpan={5} className={`${TD} text-ink-2`}>
                        Chưa có lần quét nào.
                      </td>
                    </tr>
                  )}
                  {scans.map((s) => (
                    <tr key={s.id} className={ROW}>
                      <td className={TD}>
                        <span className="font-semibold text-ink">{sourceLabel(s.source)}</span>
                        <span className="block text-xs text-ink-2 md:hidden" title={parseUtc(s.started_at).toLocaleString()}>
                          {timeAgo(s.started_at)} · <span className="font-mono">{formatInt(s.records)}</span> bản ghi
                        </span>
                        {s.error && (
                          <span className="block max-w-[11rem] truncate text-xs text-stop md:hidden" title={s.error}>
                            {s.error}
                          </span>
                        )}
                      </td>
                      <td className={`${TD} max-md:text-right`}>
                        <StatusBadge kind="scan" status={s.status} />
                      </td>
                      <td className={`${TD} text-ink-2 max-md:hidden`} title={parseUtc(s.started_at).toLocaleString()}>
                        {timeAgo(s.started_at)}
                      </td>
                      <td className={`${TD} text-right font-mono tabular-nums text-ink max-md:hidden`}>{formatInt(s.records)}</td>
                      <td className={`${TD} max-w-xs truncate text-xs text-stop max-md:hidden`} title={s.error ?? ""}>
                        {s.error ?? <span className="text-ink-2">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </Section>
        </div>

        <aside className="min-w-0 space-y-6 max-lg:order-first">
          <Section title="Quét">
            <Card className="space-y-4">
              <div className="space-y-2">
                <p className="text-sm text-ink">Quét mọi nguồn đang bật và đã cấu hình ngay bây giờ.</p>
                <Button variant="primary" onClick={scanNow} disabled={anyRunning}>
                  {anyRunning ? "Đang quét…" : "Quét ngay"}
                </Button>
              </div>
              {settings && (
                <div className="space-y-2 border-t border-rule pt-4">
                  <label htmlFor="scan-hour" className="block text-xs font-medium text-ink-2">
                    Giờ quét hằng ngày (UTC)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <Select
                      id="scan-hour"
                      className="w-28"
                      value={settings.scan_hour_utc}
                      onChange={(e) => saveSettings({ scan_hour_utc: Number(e.target.value) })}
                    >
                      {Array.from({ length: 24 }, (_, h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, "0")}:00
                        </option>
                      ))}
                    </Select>
                    <span className="text-xs text-ink-2">
                      = <span className="font-mono">{String((settings.scan_hour_utc + 7) % 24).padStart(2, "0")}:00</span> giờ Việt Nam
                    </span>
                  </div>
                  <p className="text-xs leading-5 text-ink-2">
                    Đang quét tự động lúc 8:00 và 20:00 mỗi ngày bằng lịch của máy (make install-daily); giờ này chỉ dùng khi bật scheduler của backend.
                  </p>
                </div>
              )}
            </Card>
          </Section>

          <Section title="Từ khoá trong Watchlist" aside={<span className="font-mono">{seeds.length}</span>}>
            <Card className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {seeds.length === 0 && <p className="text-sm text-ink-2">Chưa có từ khoá nào.</p>}
                {seeds.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-1 rounded-full border border-rule bg-sheet py-0.5 pl-2.5 pr-1 text-xs text-ink">
                    <Link href={`/trends/${s.keyword_id}`} className="hover:text-cyan hover:underline">
                      {s.keyword}
                    </Link>
                    <button
                      onClick={() => removeSeed(s.id)}
                      className="inline-flex size-5 items-center justify-center rounded-full text-ink-2 hover:bg-stop/10 hover:text-stop"
                      aria-label={`Xóa ${s.keyword}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <p className="text-xs text-ink-2">
                Thêm/bỏ từ khoá ở trang{" "}
                <Link href="/watchlist" className="font-medium text-cyan hover:underline">
                  Watchlist
                </Link>
                .
              </p>
            </Card>
          </Section>
        </aside>
      </div>
    </div>
  );
}
