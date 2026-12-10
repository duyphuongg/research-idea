"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card, EmptyState, ImageZoom, Notice, PageHeader } from "@/components/ui";
import { api, ApiError, type AlertItem, type AlertKind, type TelegramStatus } from "@/lib/api";

const KIND: Record<AlertKind, { icon: string; label: string }> = {
  niche: { icon: "🚀", label: "Ngách bứt phá" },
  listing: { icon: "🔥", label: "Mẫu Etsy đang lên" },
  hot_product: { icon: "⭐", label: "Sản phẩm hot" },
  shop: { icon: "🏪", label: "Shop tăng tốc" },
  topic: { icon: "🧭", label: "Ngách mới nổi" },
  shopify: { icon: "🛍️", label: "Đối thủ Shopify ra mẫu mới" },
};

/** Style for an alert kind; unknown kinds (e.g. from an older backend) get 🔔 and the raw kind. */
function kindStyle(kind: string): { icon: string; label: string } {
  return Object.prototype.hasOwnProperty.call(KIND, kind) ? KIND[kind as AlertKind] : { icon: "🔔", label: kind };
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    try {
      const body: unknown = JSON.parse(err.message);
      if (body && typeof body === "object" && "detail" in body && typeof body.detail === "string") {
        return body.detail;
      }
    } catch {
      // not JSON: fall through to the raw message
    }
    return err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

export default function AlertsPage() {
  const [items, setItems] = useState<AlertItem[] | null>(null);
  const [unreadIds, setUnreadIds] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [telegram, setTelegram] = useState<TelegramStatus | null>(null);
  const [telegramError, setTelegramError] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .listAlerts()
      .then((page) => {
        if (cancelled) return;
        setUnreadIds(new Set(page.items.filter((a) => !a.read).map((a) => a.id)));
        setItems(page.items);
        if (page.unread > 0 || page.items.some((a) => !a.read)) {
          // Own handling: a mark-read failure must not surface as a load error (retries next visit).
          api
            .markAlertsRead()
            .then(() => window.dispatchEvent(new Event("alerts:read")))
            .catch(() => {});
        }
      })
      .catch((err) => !cancelled && setError(errorText(err)));
    api
      .telegramStatus()
      .then((t) => !cancelled && setTelegram(t))
      .catch(() => !cancelled && setTelegramError(true));
    return () => {
      cancelled = true;
    };
  }, []);

  async function sendTest() {
    setTesting(true);
    setTestResult(null);
    try {
      await api.testTelegram();
      setTestResult({ ok: true, text: "Đã gửi — kiểm tra Telegram" });
    } catch (err) {
      setTestResult({ ok: false, text: errorText(err) });
    } finally {
      setTesting(false);
    }
  }

  const groups: { date: string; items: AlertItem[] }[] = [];
  for (const a of items ?? []) {
    const last = groups[groups.length - 1];
    if (last && last.date === a.scan_date) last.items.push(a);
    else groups.push({ date: a.scan_date, items: [a] });
  }

  return (
    <div>
      <PageHeader
        title="Tin mới"
        description="Phát hiện sau mỗi lần quét (8:00 và 20:00): ngách bứt phá, Etsy bứt phá, sản phẩm hot, shop tăng tốc."
        meta={groups.length > 0 && <>Lần quét gần nhất {formatDate(groups[0].date)}</>}
      />

      <Card className="mb-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 className="text-sm font-semibold text-ink">Telegram</h2>
          {telegram?.configured ? (
            <>
              <span className="inline-flex items-center gap-2 text-sm text-ink-2">
                <span
                  aria-hidden="true"
                  className={`inline-block size-2 rounded-full ${telegram.enabled ? "bg-go" : "bg-yellow"}`}
                />
                {telegram.enabled ? "Đã kết nối" : "Đã kết nối · đang tạm tắt tin tự động"}
              </span>
              <Button size="sm" onClick={sendTest} disabled={testing} className="sm:ml-auto">
                {testing ? "Đang gửi…" : "Gửi tin thử"}
              </Button>
            </>
          ) : telegram ? (
            <Notice tone="info" className="min-w-0 flex-1 basis-72">
              Chưa kết nối Telegram. Trên máy Mac, chạy <code className="font-mono text-xs">make telegram-setup</code> rồi làm
              theo hướng dẫn.
            </Notice>
          ) : telegramError ? (
            <Notice tone="error" className="min-w-0 flex-1 basis-72">
              Không kiểm tra được Telegram — thử tải lại trang.
            </Notice>
          ) : (
            <span className="h-4 w-28 animate-pulse rounded bg-rule/50" aria-label="Đang kiểm tra" />
          )}
        </div>
        {telegram?.configured && !telegram.enabled && (
          <p className="mt-2 text-xs text-ink-2">
            Tin sau mỗi lần quét, bản tin sáng và tổng kết tuần không gửi Telegram; tin vẫn lưu ở trang này. Bật lại: đổi{" "}
            <code className="font-mono">telegram_enabled: true</code> trong{" "}
            <code className="font-mono">backend/config/alerts.yaml</code>.
          </p>
        )}
        {testResult && (
          <Notice tone={testResult.ok ? "info" : "error"} className="mt-3">
            {testResult.text}
          </Notice>
        )}
      </Card>

      {items && items.length > 0 && (
        <p className="mb-3 text-xs text-ink-2">
          <span className="font-mono text-ink">{items.length}</span> tin
          {unreadIds.size > 0 && (
            <>
              {" "}
              · <span className="font-mono text-cyan">{unreadIds.size}</span> tin chưa xem (chấm xanh)
            </>
          )}
        </p>
      )}

      {error && (
        <Notice tone="error" title="Không tải được dữ liệu" className="mb-4">
          <span className="break-all font-mono text-xs">{error}</span>
        </Notice>
      )}
      {!error && items === null && (
        <Card padded={false} className="divide-y divide-rule" aria-label="Đang tải" role="status">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-start gap-3 p-3">
              <div className="size-12 shrink-0 animate-pulse rounded-lg bg-rule/50" />
              <div className="flex-1 space-y-2 pt-1">
                <div className="h-3 w-24 animate-pulse rounded bg-rule/40" />
                <div className="h-3.5 w-3/5 animate-pulse rounded bg-rule/50" />
                <div className="h-3 w-2/5 animate-pulse rounded bg-rule/40" />
              </div>
            </div>
          ))}
        </Card>
      )}
      {items && items.length === 0 && (
        <EmptyState
          title="Chưa có tin nào"
          body="Tin xuất hiện sau lần quét kế tiếp khi có ngách hoặc sản phẩm vượt ngưỡng (chỉnh trong backend/config/alerts.yaml)."
        />
      )}

      <div className="space-y-5">
        {groups.map((g) => (
          <section key={g.date} aria-label={`Ngày ${formatDate(g.date)}`}>
            <h2 className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-ink">
              <span className="font-mono">{formatDate(g.date)}</span>
              <span className="text-xs font-normal text-ink-2">{g.items.length} tin</span>
            </h2>
            <Card padded={false} className="divide-y divide-rule overflow-hidden">
              {g.items.map((a) => (
                <AlertRow key={a.id} alert={a} unread={unreadIds.has(a.id)} />
              ))}
            </Card>
          </section>
        ))}
      </div>
    </div>
  );
}

function AlertRow({ alert: a, unread }: { alert: AlertItem; unread: boolean }) {
  const kind = kindStyle(a.kind);
  return (
    <div className={`flex items-start gap-3 p-3 transition-colors hover:bg-paper/50 ${unread ? "bg-cyan/[0.04]" : ""}`}>
      {a.image_url ? (
        <ImageZoom src={a.image_url} alt={a.title} href={a.external_url ?? undefined} className="size-12 shrink-0 sm:size-14">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.image_url} alt="" loading="lazy" className="size-12 rounded-lg border border-rule object-cover sm:size-14" />
        </ImageZoom>
      ) : (
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-rule bg-paper text-xl sm:size-14"
        >
          {kind.icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {unread && (
            <span className="size-1.5 rounded-full bg-cyan" title="Tin mới">
              <span className="sr-only">Tin mới</span>
            </span>
          )}
          <span className="text-xs font-medium text-ink-2">
            <span aria-hidden="true">{kind.icon}</span> {kind.label}
          </span>
          {a.watch_keyword && (
            <span className="rounded-full bg-cyan/10 px-2 text-[11px] font-medium leading-[18px] text-cyan">{a.watch_keyword}</span>
          )}
        </p>
        <Link href={a.link} className="mt-0.5 line-clamp-2 text-sm font-semibold text-ink hover:text-cyan hover:underline">
          {a.title}
        </Link>
        <p className="mt-0.5 text-xs leading-5 text-ink-2">{a.reason}</p>
        {(a.kind === "niche" || a.kind === "topic") && (
          <Link
            href={`/niche?keyword=${encodeURIComponent(a.title)}`}
            className="mt-1 inline-block text-xs font-medium text-cyan hover:underline"
          >
            Phân tích ngách →
          </Link>
        )}
      </div>
      {a.external_url && (
        <a
          href={a.external_url}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-xs font-medium text-cyan hover:underline"
        >
          Etsy ↗
        </a>
      )}
    </div>
  );
}
