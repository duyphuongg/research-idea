"use client";

import { Fragment, Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Pace, SalesDelta, ShopIcon, WatchToggle, formatRating, formatSpl, formatUsdShort } from "@/components/ShopBits";
import Sparkline from "@/components/Sparkline";
import { Button, Card, EmptyState, FilterChip, FilterPanel, FilterRow, Notice, PageHeader, Select } from "@/components/ui";
import {
  api,
  type Shop,
  type ShopListings,
  type ShopOpened,
  type ShopQuery,
  type ShopSort,
} from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { formatDay, formatInt } from "@/lib/format";

const PAGE_SIZE = 50;

const SORTS: { value: ShopSort; label: string }[] = [
  { value: "sales_7d", label: "+Đơn 7 ngày" },
  { value: "pace", label: "Tăng tốc (so tuần trước)" },
  { value: "revenue_7d", label: "≈ Doanh thu 7 ngày" },
  { value: "listings_7d", label: "Tung mẫu 7 ngày" },
  { value: "sales_30d", label: "+Đơn 30 ngày" },
  { value: "sold_count", label: "Tổng đơn" },
  { value: "sales_per_listing", label: "Đơn/mẫu" },
  { value: "listing_count", label: "Số listing" },
  { value: "opened_at", label: "Năm mở shop" },
  { value: "review_average", label: "Rating" },
  { value: "last_seen", label: "Mới thấy" },
];
const MIN_SALES: { value: number; label: string }[] = [
  { value: 1000, label: "≥ 1,000 đơn" },
  { value: 10000, label: "≥ 10,000 đơn" },
  { value: 50000, label: "≥ 50,000 đơn" },
  { value: 100000, label: "≥ 100,000 đơn" },
];
const LISTINGS: { value: ShopListings; label: string }[] = [
  { value: "lt200", label: "< 200 mẫu" },
  { value: "200_1000", label: "200–1.000 mẫu" },
  { value: "gt1000", label: "> 1.000 mẫu" },
];
const MIN_SPL: { value: number; label: string }[] = [
  { value: 5, label: "≥ 5 đơn/mẫu" },
  { value: 10, label: "≥ 10 đơn/mẫu" },
  { value: 30, label: "≥ 30 đơn/mẫu" },
  { value: 100, label: "≥ 100 đơn/mẫu" },
];
const OPENED: { value: ShopOpened; label: string }[] = [
  { value: "2026", label: "Mở năm 2026" },
  { value: "2025plus", label: "Mở từ 2025" },
  { value: "2024plus", label: "Mở từ 2024" },
  { value: "before2024", label: "Mở trước 2024" },
];
const MIN_RATING: { value: number; label: string }[] = [
  { value: 4.5, label: "★ ≥ 4.5" },
  { value: 4.8, label: "★ ≥ 4.8" },
];

/** Quick filters: each sets a fixed patch; clicking an active chip clears it. */
const CHIPS: { label: string; patch: Partial<ShopQuery> }[] = [
  { label: "Đang lên 7 ngày", patch: { sort: "sales_7d" } },
  { label: "Đang tăng tốc", patch: { sort: "pace" } },
  { label: "Đang tung mẫu", patch: { sort: "listings_7d" } },
  { label: "Shop mới 2025–2026", patch: { opened: "2025plus" } },
  { label: "Ít listing bán nhiều", patch: { listings: "lt200", min_spl: 30 } },
  { label: "Shop lớn", patch: { min_sales: 50000 } },
];

const DEFAULTS: ShopQuery = { sort: "sales_7d", order: "desc" };
const FILTER_KEYS = ["q", "min_sales", "listings", "min_spl", "opened", "min_rating"] as const;
const URL_KEYS = [...FILTER_KEYS, "sort", "order"] as const;

function pick<T extends string>(value: string | null, allowed: readonly { value: T }[]): T | undefined {
  return allowed.find((a) => a.value === value)?.value;
}
function num(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function fromParams(params: URLSearchParams): ShopQuery {
  return {
    q: params.get("q")?.trim() || undefined,
    min_sales: num(params.get("min_sales")),
    listings: pick(params.get("listings"), LISTINGS),
    min_spl: num(params.get("min_spl")),
    opened: pick(params.get("opened"), OPENED),
    min_rating: num(params.get("min_rating")),
    sort: pick(params.get("sort"), SORTS) ?? DEFAULTS.sort,
    order: params.get("order") === "asc" ? "asc" : "desc",
    limit: PAGE_SIZE,
    offset: 0,
  };
}

/** Options for a numeric filter, keeping a value from the URL that is not in the list. */
function withCurrent(options: { value: number; label: string }[], current: number | undefined, fmt: (n: number) => string) {
  return current !== undefined && !options.some((o) => o.value === current)
    ? [...options, { value: current, label: fmt(current) }].sort((a, b) => a.value - b.value)
    : options;
}

export default function ShopsPage() {
  return (
    <Suspense fallback={null}>
      <ShopsView />
    </Suspense>
  );
}

function ShopsView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState<ShopQuery>(() => fromParams(params));
  const [text, setText] = useState(query.q ?? "");
  const [busy, setBusy] = useState<Set<number>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const [hiddenCols, toggleCol] = useHiddenColumns();
  const key = JSON.stringify(query);
  const result = useApi(key, () => api.listShops(query));
  const loading = result.loading;

  // Debounce the niche search box into the query.
  useEffect(() => {
    const q = text.trim() || undefined;
    const timer = setTimeout(() => setQuery((cur) => (cur.q === q ? cur : { ...cur, q, offset: 0 })), 350);
    return () => clearTimeout(timer);
  }, [text]);

  // Filters, sort and order live in the URL (defaults omitted) so views are shareable.
  useEffect(() => {
    const next = new URLSearchParams();
    for (const k of URL_KEYS) {
      const v = query[k];
      if (v !== undefined && v !== DEFAULTS[k]) next.set(k, String(v));
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [key, query, pathname, router]);

  const update = (patch: Partial<ShopQuery>) => setQuery((q) => ({ ...q, offset: 0, ...patch }));
  const chipActive = (patch: Partial<ShopQuery>) =>
    Object.entries(patch).every(([k, v]) => query[k as keyof ShopQuery] === v);
  const toggleChip = (patch: Partial<ShopQuery>) => {
    if (!chipActive(patch)) return update(patch);
    const cleared: Partial<ShopQuery> = {};
    for (const k of Object.keys(patch) as (keyof ShopQuery)[]) {
      (cleared as Record<string, unknown>)[k] = DEFAULTS[k];
    }
    // "Đang lên 7 ngày" is the default sort: clicking it again keeps it rather than clearing to itself.
    update(cleared);
  };
  const hasFilters = FILTER_KEYS.some((k) => query[k] !== undefined);
  const clearFilters = () => {
    setText("");
    update({ q: undefined, min_sales: undefined, listings: undefined, min_spl: undefined, opened: undefined, min_rating: undefined });
  };

  async function toggleWatch(shop: Shop) {
    setBusy((b) => new Set(b).add(shop.id));
    setMessage(null);
    try {
      const updated = shop.watched ? await api.unwatchShop(shop.id) : await api.watchShop(shop.id);
      result.mutate((d) => ({ ...d, items: d.items.map((s) => (s.id === updated.id ? updated : s)) }));
    } catch (err) {
      setMessage(String(err));
    } finally {
      setBusy((b) => {
        const next = new Set(b);
        next.delete(shop.id);
        return next;
      });
    }
  }

  const data = result.data;
  const offset = query.offset ?? 0;
  const total = data?.total ?? 0;
  const items = data?.items ?? [];
  // History depth: the longest 7-day span any listed shop has. Below 7, the "7 ngày" numbers are partial.
  const historyDays = items.reduce((max, s) => Math.max(max, s.sales_7d?.days ?? 0), 0);

  return (
    <div>
      <PageHeader
        meta={data?.latest_date && <>Dữ liệu ngày {formatDay(data.latest_date)}</>}
        title="Shop Etsy"
        description="Shop Etsy ở Mỹ app đang thấy, xếp theo số đơn bán thêm. Số đơn tính từ tổng đơn của shop chụp mỗi ngày."
      />

      <FilterPanel className="mb-4">
        <FilterRow label="Ngách">
          <input
            type="search"
            aria-label="Tìm shop theo ngách"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="vd: volleyball mom"
            className="h-9 w-full rounded-lg border border-rule bg-sheet px-3 text-sm text-ink placeholder:text-ink-2/70 hover:border-ink-2 sm:w-72"
          />
        </FilterRow>
        <FilterRow label="Quy mô">
          <Select
            aria-label="Tổng đơn"
            value={query.min_sales ?? ""}
            onChange={(e) => update({ min_sales: e.target.value ? Number(e.target.value) : undefined })}
          >
            <option value="">Mọi tổng đơn</option>
            {withCurrent(MIN_SALES, query.min_sales, (n) => `≥ ${formatInt(n)} đơn`).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Số mẫu"
            value={query.listings ?? ""}
            onChange={(e) => update({ listings: (e.target.value || undefined) as ShopListings | undefined })}
          >
            <option value="">Mọi số mẫu</option>
            {LISTINGS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Đơn/mẫu"
            value={query.min_spl ?? ""}
            onChange={(e) => update({ min_spl: e.target.value ? Number(e.target.value) : undefined })}
          >
            <option value="">Mọi đơn/mẫu</option>
            {withCurrent(MIN_SPL, query.min_spl, (n) => `≥ ${n} đơn/mẫu`).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </FilterRow>
        <FilterRow label="Shop">
          <Select
            aria-label="Năm mở shop"
            value={query.opened ?? ""}
            onChange={(e) => update({ opened: (e.target.value || undefined) as ShopOpened | undefined })}
          >
            <option value="">Mọi năm mở</option>
            {OPENED.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Rating"
            value={query.min_rating ?? ""}
            onChange={(e) => update({ min_rating: e.target.value ? Number(e.target.value) : undefined })}
          >
            <option value="">Mọi rating</option>
            {withCurrent(MIN_RATING, query.min_rating, (n) => `★ ≥ ${n}`).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </FilterRow>
        <FilterRow label="Lọc nhanh">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc nhanh">
            {CHIPS.map((c) => {
              const active = chipActive(c.patch);
              return (
                <button
                  key={c.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleChip(c.patch)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active ? "border-cyan bg-cyan/10 text-cyan" : "border-rule bg-sheet text-ink hover:border-cyan/40 hover:text-cyan"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </FilterRow>
        {hasFilters && (
          <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-3">
            {query.q && (
              <FilterChip
                onRemove={() => {
                  setText("");
                  update({ q: undefined });
                }}
                label="Bỏ tìm ngách"
              >
                Ngách: <span className="font-medium">{query.q}</span>
              </FilterChip>
            )}
            <Button size="sm" variant="ghost" className="ml-auto text-cyan" onClick={clearFilters}>
              Bỏ hết lọc
            </Button>
          </div>
        )}
      </FilterPanel>

      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink-2">
          {data ? (
            <>
              Hiển thị{" "}
              <span className="font-mono text-ink">{items.length ? `${offset + 1}–${offset + items.length}` : 0}</span> /{" "}
              <span className="font-mono text-ink">{formatInt(total)}</span> shop
            </>
          ) : (
            "\u00a0"
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <ColumnChooser hidden={hiddenCols} onToggle={toggleCol} />
          <label className="flex items-center gap-2 text-xs text-ink-2">
            Sắp xếp
            <Select aria-label="Sắp xếp" value={query.sort} onChange={(e) => update({ sort: e.target.value as ShopSort })}>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </label>
          <Button
            size="sm"
            aria-label={query.order === "asc" ? "Đang tăng dần — đổi sang giảm dần" : "Đang giảm dần — đổi sang tăng dần"}
            title={query.order === "asc" ? "Tăng dần" : "Giảm dần"}
            onClick={() => update({ order: query.order === "asc" ? "desc" : "asc" })}
          >
            <span aria-hidden="true">{query.order === "asc" ? "↑" : "↓"}</span>
            <span className="max-sm:hidden">{query.order === "asc" ? "Tăng dần" : "Giảm dần"}</span>
          </Button>
        </div>
      </div>

      {!loading && items.length > 0 && historyDays < 7 && (
        <Notice tone="info" className="mb-3">
          {historyDays === 0
            ? "Đang thu thập dữ liệu shop — số đơn 7 ngày có sau 7 ngày chụp liên tục."
            : `Số đơn 7 ngày cần đủ 7 ngày dữ liệu — hiện tính từ ${historyDays} ngày.`}
        </Notice>
      )}
      {message && (
        <Notice tone="error" className="mb-3">
          <span className="break-all font-mono text-xs">{message}</span>
        </Notice>
      )}
      {result.error && !loading && (
        <Notice tone="error" title="Không tải được dữ liệu" className="mb-4">
          <span className="break-all font-mono text-xs">{result.error}</span>
        </Notice>
      )}
      {loading && !data && (
        <Card padded={false} className="space-y-2 p-3" aria-label="Đang tải" role="status">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="h-10 animate-pulse rounded bg-rule/40" />
          ))}
        </Card>
      )}
      {!loading &&
        data &&
        items.length === 0 &&
        (hasFilters ? (
          <EmptyState
            title="Không có shop khớp bộ lọc"
            body="Thử bỏ bớt bộ lọc hoặc tìm ngách khác."
            action={
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Bỏ hết lọc
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="Chưa có shop nào"
            body="Shop xuất hiện sau lần quét Etsy kế tiếp (8:00 hoặc 20:00). Số đơn 7 ngày cần vài ngày dữ liệu."
          />
        ))}

      {items.length > 0 && (
        <Card padded={false} className={`relative overflow-x-auto ${loading ? "opacity-60" : ""}`}>
          <ShopTable items={items} busy={busy} onToggle={toggleWatch} hidden={hiddenCols} />
        </Card>
      )}

      {total > PAGE_SIZE && (
        <nav aria-label="Phân trang" className="mt-6 flex items-center justify-center gap-4 text-sm">
          <Button
            size="sm"
            disabled={offset === 0}
            onClick={() => setQuery((q) => ({ ...q, offset: Math.max(0, offset - PAGE_SIZE) }))}
          >
            ← Trước
          </Button>
          <span className="font-mono text-xs text-ink-2">
            {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} / {total}
          </span>
          <Button
            size="sm"
            disabled={offset + PAGE_SIZE >= total}
            onClick={() => setQuery((q) => ({ ...q, offset: offset + PAGE_SIZE }))}
          >
            Sau →
          </Button>
        </nav>
      )}
    </div>
  );
}

const TH_BASE = "whitespace-nowrap px-3 py-2.5 text-xs font-medium text-ink-2";
const TH = `${TH_BASE} text-right`;
const TD = "whitespace-nowrap px-3 py-2.5 text-right font-mono text-[13px] tabular-nums text-ink";

type Col = { key: string; label: string; title?: string; head?: string; cell: (s: Shop) => ReactNode };

/** Columns the user can hide, the main metric first so it stays on screen on phones. Shop name, +Đơn 7 ngày and the watch toggle always show. */
const COLUMNS: Col[] = [
  {
    key: "sales_7d",
    label: "+Đơn 7 ngày",
    title: "Số đơn thêm trong 7 ngày; dòng dưới: nhanh/chậm hơn tuần trước",
    head: "text-cyan",
    cell: (s) => (
      <td className={`${TD} font-medium`}>
        <SalesDelta delta={s.sales_7d} window={7} />
        {s.pace !== null && (
          <span className="block text-[11px] leading-4">
            <Pace pace={s.pace} />
            <span className="sr-only"> so với tuần trước</span>
          </span>
        )}
      </td>
    ),
  },
  {
    key: "revenue_7d",
    label: "≈ $ 7 ngày",
    title: "Ước tính doanh thu 7 ngày: đơn 7 ngày × giá trung vị các mẫu của shop",
    cell: (s) => <td className={TD}>{formatUsdShort(s.revenue_7d)}</td>,
  },
  {
    key: "sales_30d",
    label: "+Đơn 30 ngày",
    cell: (s) => (
      <td className={TD}>
        <SalesDelta delta={s.sales_30d} window={30} />
      </td>
    ),
  },
  {
    key: "spark",
    label: "30 ngày",
    title: "Tổng đơn theo ngày, 30 ngày gần nhất",
    cell: (s) => (
      <td className="px-3 py-1.5 text-right">
        <span className="inline-flex align-middle">
          <Sparkline values={s.spark} width={64} height={20} />
        </span>
      </td>
    ),
  },
  { key: "sold", label: "Tổng đơn", cell: (s) => <td className={TD}>{formatInt(s.sold_count)}</td> },
  {
    key: "listings",
    label: "Số mẫu",
    cell: (s) => (
      <td className={TD}>
        {formatInt(s.listing_count)}
        {s.listings_7d && s.listings_7d.value !== 0 && (
          <span
            className={`block text-[11px] leading-4 ${s.listings_7d.value > 0 ? "text-go" : "text-ink-2"}`}
            title={`Listing ${s.listings_7d.value > 0 ? "thêm" : "bớt"} trong ${s.listings_7d.days} ngày`}
          >
            {s.listings_7d.value > 0 ? "+" : "−"}
            {formatInt(Math.abs(s.listings_7d.value))} mẫu
          </span>
        )}
      </td>
    ),
  },
  { key: "spl", label: "Đơn/mẫu", cell: (s) => <td className={TD}>{formatSpl(s.sales_per_listing)}</td> },
  { key: "rating", label: "Rating", cell: (s) => <td className={TD}>{formatRating(s.review_average)}</td> },
  { key: "opened", label: "Mở năm", cell: (s) => <td className={TD}>{s.opened_year ?? "—"}</td> },
];
const FIXED_COLUMNS = new Set(["sales_7d"]);

/* Hidden columns live in localStorage; useSyncExternalStore keeps the server render (all columns) hydration-safe. */
const HIDDEN_KEY = "shops.hiddenColumns";
const hiddenListeners = new Set<() => void>();
function readHidden(): string {
  try {
    return localStorage.getItem(HIDDEN_KEY) ?? "";
  } catch {
    return "";
  }
}
function writeHidden(keys: string[]) {
  try {
    localStorage.setItem(HIDDEN_KEY, keys.join(","));
  } catch {
    // private mode: the choice just isn't kept
  }
  hiddenListeners.forEach((l) => l());
}
function subscribeHidden(listener: () => void) {
  hiddenListeners.add(listener);
  return () => {
    hiddenListeners.delete(listener);
  };
}
function useHiddenColumns(): [Set<string>, (key: string) => void] {
  const raw = useSyncExternalStore(subscribeHidden, readHidden, () => "");
  const hidden = new Set(raw.split(",").filter(Boolean));
  const toggle = (key: string) => {
    const next = new Set(hidden);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    writeHidden([...next]);
  };
  return [hidden, toggle];
}

function ColumnChooser({ hidden, onToggle }: { hidden: Set<string>; onToggle: (key: string) => void }) {
  return (
    <details className="relative">
      <summary className="inline-flex h-7 cursor-pointer list-none items-center gap-1 rounded-lg border border-rule bg-sheet px-2.5 text-xs font-medium text-ink hover:bg-paper [&::-webkit-details-marker]:hidden">
        Cột{hidden.size > 0 && <span className="text-ink-2"> (ẩn {hidden.size})</span>}
      </summary>
      <div className="absolute left-0 z-30 mt-1 w-48 rounded-lg border border-rule bg-sheet p-2 shadow-md sm:left-auto sm:right-0">
        {COLUMNS.filter((c) => !FIXED_COLUMNS.has(c.key)).map((c) => (
          <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm text-ink hover:bg-paper">
            <input type="checkbox" className="accent-cyan" checked={!hidden.has(c.key)} onChange={() => onToggle(c.key)} />
            {c.label}
          </label>
        ))}
      </div>
    </details>
  );
}

function ShopTable({
  items,
  busy,
  onToggle,
  hidden,
}: {
  items: Shop[];
  busy: Set<number>;
  onToggle: (s: Shop) => void;
  hidden: Set<string>;
}) {
  const cols = COLUMNS.filter((c) => !hidden.has(c.key));
  return (
    <table className={`w-full border-collapse text-sm ${cols.length > 5 ? "min-w-[960px]" : "min-w-[600px]"}`}>
      <thead className="border-b border-rule bg-paper/60">
        <tr>
          <th scope="col" className={`${TH_BASE} sticky left-0 z-10 bg-[#f8f8f8] shadow-[1px_0_0_var(--color-rule)] text-left`}>
            Shop
          </th>
          {cols.map((c) => (
            <th key={c.key} scope="col" className={`${TH} ${c.head ?? ""}`} title={c.title}>
              {c.label}
            </th>
          ))}
          <th scope="col" className={`${TH_BASE} w-12 text-center`}>
            <span className="sr-only">Theo dõi</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-rule">
        {items.map((s) => (
          <tr key={s.id} className="group hover:bg-paper/50">
            <th scope="row" className="sticky left-0 z-10 bg-sheet shadow-[1px_0_0_var(--color-rule)] px-3 py-2 text-left font-normal group-hover:bg-[#f9f9f9]">
              <span className="flex max-w-[150px] items-center sm:max-w-[196px] gap-2">
                <ShopIcon shop={s} />
                <Link href={`/shops/${s.id}`} className="truncate font-semibold text-ink hover:text-cyan">
                  {s.name}
                </Link>
                {s.url && (
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Mở ${s.name} trên Etsy`}
                    title="Mở trên Etsy"
                    className="shrink-0 text-xs text-ink-2 hover:text-ink"
                  >
                    ↗
                  </a>
                )}
              </span>
            </th>
            {cols.map((c) => (
              <Fragment key={c.key}>{c.cell(s)}</Fragment>
            ))}
            <td className="px-3 py-1.5 text-center">
              <WatchToggle shop={s} busy={busy.has(s.id)} onToggle={() => onToggle(s)} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
