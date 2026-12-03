"use client";

import { type FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import IpBadge from "@/components/IpBadge";
import { CARD_CLASS, CardImage, TAG_CHIP } from "@/components/SignalCard";
import { Button, EmptyState, Notice, PageHeader, Tabs } from "@/components/ui";
import { ApiError, api, type Competitor, type CompetitorProductPage } from "@/lib/api";
import { formatPrice, timeAgo } from "@/lib/format";

const PAGE_SIZE = 60;

export default function CompetitorsPage() {
  return (
    <Suspense fallback={null}>
      <CompetitorsView />
    </Suspense>
  );
}

function CompetitorsView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const selected = params.get("domain");
  const newOnly = params.get("new") === "1";

  const [stores, setStores] = useState<Competitor[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);

  const loadStores = useCallback(
    () =>
      api
        .listCompetitors()
        .then((s) => {
          setStores(s);
          setError(null);
        })
        .catch((err) => setError(String(err))),
    [],
  );

  useEffect(() => {
    loadStores();
  }, [loadStores]);

  const select = (domain: string | null, onlyNew = false) => {
    const q = new URLSearchParams();
    if (domain) q.set("domain", domain);
    if (domain && onlyNew) q.set("new", "1");
    router.replace(q.size ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  // Default to the store with the most new products once the list loads.
  const active = selected ?? stores?.[0]?.domain ?? null;

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;
    setAdding(true);
    setMessage({ tone: "info", text: "Đang đọc danh sách sản phẩm của shop…" });
    try {
      const store = await api.addCompetitor(url.trim());
      setUrl("");
      setMessage({
        tone: "info",
        text: `Đã thêm ${store.name} (${store.product_count ?? 0} sản phẩm). Mẫu đăng sau hôm nay sẽ được đánh dấu "Mới".`,
      });
      await loadStores();
      select(store.domain);
    } catch (err) {
      const text = err instanceof ApiError ? apiDetail(err) : String(err);
      setMessage({ tone: "error", text });
    } finally {
      setAdding(false);
    }
  }

  async function remove(store: Competitor) {
    if (!window.confirm(`Bỏ theo dõi ${store.name}? Danh sách sản phẩm đã lưu của shop này sẽ bị xoá.`)) return;
    try {
      await api.removeCompetitor(store.domain);
      setMessage({ tone: "info", text: `Đã bỏ theo dõi ${store.name}.` });
      if (active === store.domain) select(null);
      await loadStores();
    } catch (err) {
      setMessage({ tone: "error", text: String(err) });
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Đối thủ Shopify"
        title="Shop Shopify đang ra mẫu gì"
        description="Thêm shop POD chạy Shopify của đối thủ. Mỗi lần quét (8:00 và 20:00), app đọc danh sách sản phẩm công khai của shop và đánh dấu mẫu mới đăng."
      />

      <form onSubmit={add} className="mb-3 flex flex-wrap items-end gap-2 rounded-md border border-rule bg-sheet p-3 shadow-card">
        <label className="min-w-0 flex-1 basis-64">
          <span className="eyebrow mb-1 block text-ink-2">Địa chỉ shop</span>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="vd: shopabc.com hoặc https://shopabc.com/collections/all"
            className="h-9 w-full rounded-md border border-rule bg-sheet px-3 text-sm text-ink placeholder:text-ink-2/70 focus:border-ink-2 focus:outline-none"
            disabled={adding}
          />
        </label>
        <Button type="submit" variant="primary" disabled={adding || !url.trim()}>
          {adding ? "Đang thêm…" : "+ Theo dõi shop"}
        </Button>
      </form>
      <p className="mb-5 text-xs leading-5 text-ink-2">
        Chỉ dùng được với shop chạy Shopify (đa số brand POD/DTC). Lần đầu thêm, toàn bộ sản phẩm hiện có được lưu làm mốc —
        từ lần quét sau, mẫu mới xuất hiện mới được đánh dấu &quot;Mới&quot; và báo 🛍️ khi một shop ra từ 3 mẫu trở lên.
      </p>

      {message && (
        <Notice tone={message.tone} className="mb-4">
          {message.text}
        </Notice>
      )}
      {error && (
        <Notice tone="error" title="Không tải được danh sách shop" className="mb-4">
          <span className="break-all font-mono text-xs">{error}</span>
        </Notice>
      )}
      {stores === null && !error && <p className="py-6 text-sm text-ink-2">Đang tải…</p>}
      {stores && stores.length === 0 && (
        <EmptyState
          title="Chưa theo dõi shop nào"
          body="Dán địa chỉ một shop Shopify bán áo POD của đối thủ vào ô phía trên để bắt đầu."
        />
      )}

      {stores && stores.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <ul aria-label="Shop đang theo dõi" className="divide-y divide-rule self-start overflow-hidden rounded-md border border-rule bg-sheet shadow-card">
            {stores.map((s) => (
              <li key={s.domain} className={active === s.domain ? "bg-paper" : ""}>
                <div className="flex items-start gap-2 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => select(s.domain)}
                    aria-current={active === s.domain ? "true" : undefined}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <span className={`truncate text-sm ${active === s.domain ? "font-semibold" : "font-medium"} text-ink`}>
                        {s.name}
                      </span>
                      {s.new_count > 0 && (
                        <span className="shrink-0 rounded-full bg-cyan px-1.5 font-mono text-[11px] font-medium leading-5 text-ink">
                          +{s.new_count}
                        </span>
                      )}
                    </span>
                    <span className="block truncate font-mono text-[11px] text-ink-2">{s.domain}</span>
                    <span className={`block text-[11px] ${s.last_status === "failed" ? "text-stop" : "text-ink-2"}`}>
                      {s.last_status === "failed"
                        ? `Lỗi lần quét ${timeAgo(s.last_checked_at)}`
                        : `${s.product_count ?? 0} sản phẩm · quét ${timeAgo(s.last_checked_at)}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(s)}
                    className="shrink-0 rounded px-1 text-xs text-ink-2 hover:text-stop"
                    aria-label={`Bỏ theo dõi ${s.name}`}
                    title="Bỏ theo dõi"
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {active && <StoreProducts key={active} domain={active} newOnly={newOnly} onTab={(n) => select(active, n)} />}
        </div>
      )}
    </div>
  );
}

/** Shopify's CDN resizes on request; cards never need more than ~600px. */
function thumb(url: string | null): string | null {
  if (!url || !url.includes("cdn.shopify.com")) return url;
  return `${url}${url.includes("?") ? "&" : "?"}width=600`;
}

/** first_seen_on is a scan date (no time): "hôm nay", "hôm qua", or dd/mm. */
function seenOn(iso: string): string {
  const today = new Date();
  const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (iso === local(today)) return "hôm nay";
  if (iso === local(yesterday)) return "hôm qua";
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

function apiDetail(err: ApiError): string {
  try {
    const body = JSON.parse(err.message.slice(err.message.indexOf("{")));
    if (typeof body.detail === "string") return body.detail;
  } catch {
    // not JSON
  }
  return err.message;
}

function StoreProducts({ domain, newOnly, onTab }: { domain: string; newOnly: boolean; onTab: (newOnly: boolean) => void }) {
  const [page, setPage] = useState<CompetitorProductPage | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .competitorProducts(domain, { new_only: newOnly, limit: PAGE_SIZE, offset })
      .then((p) => !cancelled && (setPage(p), setError(null)))
      .catch((err) => !cancelled && setError(String(err)));
    return () => {
      cancelled = true;
    };
  }, [domain, newOnly, offset]);

  const store = page?.store;
  return (
    <section aria-label={store?.name ?? domain} className="min-w-0">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-wide truncate font-display text-xl font-extrabold text-ink">{store?.name ?? domain}</h2>
          <a href={`https://${domain}`} target="_blank" rel="noopener noreferrer" className="font-mono text-xs text-ink-2 hover:text-ink">
            {domain} ↗
          </a>
        </div>
      </div>
      {store?.last_status === "failed" && store.last_error && (
        <Notice tone="error" title="Lần quét gần nhất lỗi" className="mb-3">
          <span className="break-all font-mono text-xs">{store.last_error}</span>
        </Notice>
      )}
      <Tabs<"all" | "new">
        label="Lọc sản phẩm"
        value={newOnly ? "new" : "all"}
        onChange={(v) => {
          setOffset(0);
          onTab(v === "new");
        }}
        items={[
          { value: "all", label: "Tất cả", count: store?.product_count ?? null },
          { value: "new", label: "Mới 7 ngày", count: store ? store.new_count : null },
        ]}
        className="mb-4"
      />
      {error && <Notice tone="error">{error}</Notice>}
      {!page && !error && <p className="py-6 text-sm text-ink-2">Đang tải…</p>}
      {page && page.items.length === 0 && (
        <EmptyState
          title={newOnly ? "Chưa có mẫu mới" : "Chưa có sản phẩm"}
          body={newOnly ? "Mẫu shop đăng sau khi bạn thêm sẽ hiện ở đây sau lần quét kế tiếp." : "Shop này chưa có sản phẩm công khai."}
        />
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
        {page?.items.map((p) => (
          <article key={p.product_id} className={CARD_CLASS}>
            <CardImage
              src={thumb(p.image_url)}
              alt={p.title}
              href={p.url}
              topLeft={
                p.new ? (
                  <span className="inline-flex rounded-full bg-cyan px-2 text-[11px] font-semibold leading-[18px] text-ink">Mới</span>
                ) : undefined
              }
            />
            <div className="flex flex-1 flex-col gap-1.5 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-ink-2">{p.product_type ?? "—"}</span>
                <span className="shrink-0 font-mono text-[13px] font-medium text-ink">{formatPrice(p.price, "USD")}</span>
              </div>
              <a
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className="line-clamp-2 min-h-10 text-sm font-medium leading-5 text-ink hover:underline"
              >
                {p.title}
              </a>
              <p className="text-xs text-ink-2">
                {p.new ? `Mẫu mới · thấy ${seenOn(p.first_seen_on)}` : `Đăng ${timeAgo(p.published_at)}`}
              </p>
              <div className="mt-auto flex flex-wrap gap-1 pt-1">
                <IpBadge level={p.ip_level} />
                {p.tags.slice(0, 3).map((t) => (
                  <span key={t} className={TAG_CHIP}>
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>
      {page && page.total > PAGE_SIZE && (
        <nav aria-label="Phân trang" className="mt-6 flex items-center justify-center gap-4 text-sm">
          <Button size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
            ← Trước
          </Button>
          <span className="font-mono text-xs text-ink-2">
            {offset + 1}–{Math.min(offset + PAGE_SIZE, page.total)} / {page.total}
          </span>
          <Button size="sm" disabled={offset + PAGE_SIZE >= page.total} onClick={() => setOffset(offset + PAGE_SIZE)}>
            Sau →
          </Button>
        </nav>
      )}
    </section>
  );
}
