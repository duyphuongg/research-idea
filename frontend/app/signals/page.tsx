"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import SignalCard from "@/components/SignalCard";
import { Button, ButtonLink, Checkbox, EmptyState, FilterChip, FilterPanel, FilterRow, Hint, Notice, PageHeader, Select, Tabs } from "@/components/ui";
import { api, type CalendarOccasion, type HotTag, type SignalQuery, type SignalSort, type Seed } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { formatDay, formatNumber } from "@/lib/format";

const PAGE_SIZE = 60;

const TABS: { value: NonNullable<SignalQuery["status"]>; label: string }[] = [
  { value: "signals", label: "Đang lên" },
  { value: "super_breakout", label: "Mới bứt phá" },
  { value: "steady_grower", label: "Tăng đều" },
  { value: "graduated", label: "Bán ổn định" },
  { value: "calibrating", label: "Đang đo" },
  { value: "all", label: "Tất cả" },
];

const AGES: { value: number | undefined; label: string }[] = [
  { value: undefined, label: "Mọi tuổi" },
  { value: 7, label: "≤ 7 ngày" },
  { value: 14, label: "≤ 14 ngày" },
  { value: 30, label: "≤ 30 ngày" },
  { value: 45, label: "≤ 45 ngày" },
];

const SORTS: { value: SignalSort; label: string }[] = [
  { value: "speed", label: "Lưu nhanh nhất" },
  { value: "new_hot", label: "Vừa vào nhóm đang lên" },
  { value: "heating", label: "Đang nóng lên" },
  { value: "delta_saves", label: "Lượt lưu tăng hôm qua" },
  { value: "dsr", label: "Tỉ lệ lưu cao" },
  { value: "delta_views", label: "Lượt xem tăng" },
  { value: "newest", label: "Mới đăng" },
];

type ProductType = NonNullable<SignalQuery["product_type"]>;
const PRODUCT_TYPES: { value: ProductType; label: string }[] = [
  { value: "tshirt", label: "Áo thun" },
  { value: "sweatshirt", label: "Sweatshirt" },
  { value: "hoodie", label: "Hoodie" },
];

// Price bands in USD: [min, max) as the API takes inclusive bounds, the next band starts a cent higher.
const PRICES: { value: string; label: string; min?: number; max?: number }[] = [
  { value: "", label: "Mọi giá" },
  { value: "0-20", label: "Dưới $20", max: 19.99 },
  { value: "20-30", label: "$20–30", min: 20, max: 29.99 },
  { value: "30-45", label: "$30–45", min: 30, max: 44.99 },
  { value: "45-", label: "Từ $45", min: 45 },
];

const SPEEDS = [1, 2, 5, 10];
const DSRS = [0.03, 0.05, 0.1];
const PER_SHOP = 3;

const num = (v: string | null): number | undefined => {
  if (v === null || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

export default function SignalsPage() {
  return (
    <Suspense fallback={null}>
      <SignalsView />
    </Suspense>
  );
}

const STATUS_VALUES = TABS.map((t) => t.value);
const SORT_VALUES = SORTS.map((s) => s.value);
const AGE_VALUES = AGES.map((a) => a.value).filter((v): v is number => v !== undefined);

function SignalsView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const paramStatus = STATUS_VALUES.find((v) => v === params.get("status"));
  const paramSort = SORT_VALUES.find((v) => v === params.get("sort"));
  const paramAge = AGE_VALUES.find((v) => String(v) === params.get("max_age"));
  const [query, setQuery] = useState<SignalQuery>({
    status: paramStatus ?? "signals",
    keyword: params.get("keyword")?.trim() || undefined,
    sort: paramSort ?? "speed",
    max_age: paramAge,
    product_type: PRODUCT_TYPES.find((t) => t.value === params.get("product_type"))?.value,
    occasion: params.get("occasion") || undefined,
    min_price: num(params.get("min_price")),
    max_price: num(params.get("max_price")),
    min_speed: num(params.get("min_speed")),
    min_dsr: num(params.get("min_dsr")),
    shop: params.get("shop") || undefined,
    hide_ip: params.get("hide_ip") === "1" || undefined,
    per_shop: num(params.get("per_shop")),
    limit: PAGE_SIZE,
    offset: 0,
  });
  const [seeds, setSeeds] = useState<Seed[]>([]);
  const [hotTags, setHotTags] = useState<HotTag[]>([]);
  const [occasions, setOccasions] = useState<CalendarOccasion[]>([]);
  const key = JSON.stringify(query);
  const result = useApi(key, () => api.listSignals(query));
  const loading = result.loading;

  useEffect(() => {
    api.listSeeds().then(setSeeds).catch(() => setSeeds([]));
    api.hotTags(15).then(setHotTags).catch(() => setHotTags([]));
    api.listOccasions().then(setOccasions).catch(() => setOccasions([]));
  }, []);

  // Keep the filters (not the page offset) in the URL so a view is shareable and deep-linkable.
  useEffect(() => {
    const next = new URLSearchParams();
    if (query.keyword) next.set("keyword", query.keyword);
    if (query.status && query.status !== "signals") next.set("status", query.status);
    if (query.sort && query.sort !== "speed") next.set("sort", query.sort);
    if (query.max_age) next.set("max_age", String(query.max_age));
    for (const k of ["product_type", "occasion", "min_price", "max_price", "min_speed", "min_dsr", "shop", "per_shop"] as const) {
      const v = query[k];
      if (v !== undefined && v !== "") next.set(k, String(v));
    }
    if (query.hide_ip) next.set("hide_ip", "1");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [query, pathname, router]);

  const update = (patch: Partial<SignalQuery>) => setQuery((q) => ({ ...q, offset: 0, ...patch }));
  const offset = query.offset ?? 0;
  const total = result.data?.total ?? 0;
  const counts = result.data?.counts;
  const tabCount = (value: string): number | undefined => {
    if (!counts) return undefined;
    if (value === "all") return Object.values(counts).reduce((a, b) => a + b, 0);
    if (value === "signals") return ["super_breakout", "steady_grower"].reduce((a, s) => a + (counts[s] ?? 0), 0);
    return counts[value] ?? 0;
  };

  const priceValue =
    PRICES.find((p) => p.min === query.min_price && p.max === query.max_price)?.value ??
    (query.min_price !== undefined || query.max_price !== undefined ? "custom" : "");
  const filtered =
    !!query.product_type || !!query.occasion || query.min_price !== undefined || query.max_price !== undefined ||
    query.min_speed !== undefined || query.min_dsr !== undefined || !!query.shop || !!query.hide_ip ||
    query.per_shop !== undefined;
  const clearFilters = () =>
    update({
      product_type: undefined, occasion: undefined, min_price: undefined, max_price: undefined,
      min_speed: undefined, min_dsr: undefined, shop: undefined, hide_ip: undefined, per_shop: undefined,
    });

  const updatedOn = result.data?.updated_on;
  const tabs = TABS.map((t) => ({ value: t.value, label: t.label, count: tabCount(t.value) }));

  return (
    <div>
      <PageHeader
        meta={updatedOn && <>Dữ liệu ngày {formatDay(updatedOn)}</>}
        title="Mẫu Etsy đang lên"
        description="Mẫu áo mới đăng (≤ 45 ngày) của shop ở Mỹ đang được khách bấm lưu nhanh — dấu hiệu sớm của mẫu sắp bán chạy."
      />

      <FilterPanel className="mb-4">
        <FilterRow label="Sản phẩm">
          <Select
            aria-label="Từ khoá trong Watchlist"
            value={query.keyword ?? ""}
            onChange={(e) => update({ keyword: e.target.value || undefined })}
          >
            <option value="">Mọi từ khoá</option>
            {query.keyword && !seeds.some((s) => s.keyword === query.keyword) && (
              <option value={query.keyword}>{query.keyword}</option>
            )}
            {seeds.map((s) => (
              <option key={s.id} value={s.keyword}>
                {s.keyword}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Loại áo"
            value={query.product_type ?? ""}
            onChange={(e) => update({ product_type: (e.target.value || undefined) as ProductType | undefined })}
          >
            <option value="">Mọi loại áo</option>
            {PRODUCT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Dịp"
            className="max-w-48 truncate"
            value={query.occasion ?? ""}
            onChange={(e) => update({ occasion: e.target.value || undefined })}
          >
            <option value="">Mọi dịp</option>
            {query.occasion && !occasions.some((o) => o.key === query.occasion) && (
              <option value={query.occasion}>{query.occasion}</option>
            )}
            {occasions.map((o) => (
              <option key={o.key} value={o.key}>
                {o.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Giá"
            value={priceValue}
            onChange={(e) => {
              const band = PRICES.find((p) => p.value === e.target.value);
              update({ min_price: band?.min, max_price: band?.max });
            }}
          >
            {priceValue === "custom" && (
              <option value="custom">
                ${query.min_price ?? 0}–{query.max_price ?? "…"}
              </option>
            )}
            {PRICES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
        </FilterRow>
        <FilterRow label="Hiệu suất">
          <Select
            aria-label="Lượt lưu mỗi ngày tối thiểu"
            value={query.min_speed ?? ""}
            onChange={(e) => update({ min_speed: num(e.target.value) })}
          >
            <option value="">Mọi tốc độ lưu</option>
            {SPEEDS.map((v) => (
              <option key={v} value={v}>
                ≥ {v} lượt lưu/ngày
              </option>
            ))}
          </Select>
          <Select
            aria-label="Tỉ lệ lưu tối thiểu"
            value={query.min_dsr ?? ""}
            onChange={(e) => update({ min_dsr: num(e.target.value) })}
          >
            <option value="">Mọi tỉ lệ lưu</option>
            {DSRS.map((v) => (
              <option key={v} value={v}>
                Tỉ lệ lưu ≥ {Math.round(v * 100)}%
              </option>
            ))}
          </Select>
          <Select
            aria-label="Tuổi mẫu"
            value={query.max_age ?? ""}
            onChange={(e) => update({ max_age: e.target.value ? Number(e.target.value) : undefined })}
          >
            {AGES.map((a) => (
              <option key={a.label} value={a.value ?? ""}>
                {a.label}
              </option>
            ))}
          </Select>
        </FilterRow>
        <FilterRow label="Hiển thị">
          <span className="inline-flex items-center gap-1.5">
            <Checkbox
              label="Ẩn mẫu 🔴 thương hiệu"
              checked={!!query.hide_ip}
              onChange={(e) => update({ hide_ip: e.target.checked || undefined })}
            />
            <Hint term="an_thuong_hieu" />
          </span>
          <Checkbox
            label={`Tối đa ${PER_SHOP} mẫu mỗi shop`}
            checked={query.per_shop !== undefined}
            onChange={(e) => update({ per_shop: e.target.checked ? PER_SHOP : undefined })}
          />
        </FilterRow>
        {hotTags.length > 0 && (
          <FilterRow label="Tag hot">
            {hotTags.map((t) => (
              <Link
                key={t.tag}
                href={`/tools?tool=research&tag=${encodeURIComponent(t.tag)}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-sheet px-2 py-1 text-xs text-ink hover:border-cyan/40 hover:text-cyan"
                title={`${t.hot_listings} mẫu bán tốt (Mới bứt phá, Tăng đều, Bán ổn định) dùng tag này — bấm để nghiên cứu`}
              >
                #{t.tag}
                <span className="font-mono text-[11px] text-ink-2">{t.hot_listings}</span>
              </Link>
            ))}
          </FilterRow>
        )}
        {(query.shop || query.keyword || filtered) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-3">
            {query.shop && (
              <FilterChip onRemove={() => update({ shop: undefined })} label="Bỏ lọc shop">
                Shop:{" "}
                <Link href={`/shops?q=${encodeURIComponent(query.shop)}`} className="font-medium hover:underline">
                  {query.shop}
                </Link>
              </FilterChip>
            )}
            {query.keyword && (
              <FilterChip onRemove={() => update({ keyword: undefined })} label="Bỏ lọc từ khoá">
                Từ khoá: <span className="font-medium">{query.keyword}</span>
              </FilterChip>
            )}
            {filtered && (
              <Button size="sm" variant="ghost" className="ml-auto text-cyan" onClick={clearFilters}>
                Bỏ hết lọc
              </Button>
            )}
          </div>
        )}
      </FilterPanel>

      <div className="mb-2 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <Tabs label="Trạng thái tín hiệu" items={tabs} value={query.status ?? "signals"} onChange={(v) => update({ status: v })} className="min-w-0 flex-1" />
        <label className="flex shrink-0 items-center gap-2 text-xs text-ink-2">
          Sắp xếp
          <Select aria-label="Sắp xếp" value={query.sort} onChange={(e) => update({ sort: e.target.value as SignalSort })}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <p className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
        {result.data && (
          <span>
            Hiển thị <span className="font-mono text-ink">{result.data.items.length ? `${offset + 1}–${offset + result.data.items.length}` : 0}</span> /{" "}
            <span className="font-mono text-ink">{formatNumber(total)}</span> mẫu
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          Số to = lượt lưu mỗi ngày <Hint term="tang_deu" />
        </span>
        <span className="inline-flex items-center gap-1">
          Mới bứt phá <Hint term="bung_no" />
        </span>
        <span className="inline-flex items-center gap-1">
          Tăng đều <Hint term="tang_deu_status" />
        </span>
        <span className="inline-flex items-center gap-1">
          Bán ổn định <Hint term="da_chin" />
        </span>
        <span>Lượt lưu là tín hiệu khách quan tâm, không phải số đơn bán.</span>
      </p>
      {result.data && result.data.missing_days.length > 0 && (
        <Notice tone="warn" title="Có ngày app không quét" className="mb-4">
          Không có dữ liệu ngày {result.data.missing_days.map((d) => formatDay(d).slice(0, 5)).join(", ")}. Lượt lưu
          mỗi ngày quanh những ngày đó được chia đều nên kém chính xác hơn.
        </Notice>
      )}

      {result.error && !loading && (
        <Notice tone="error" title="Không tải được dữ liệu" className="mb-4">
          <span className="break-all font-mono text-xs">{result.error}</span>
        </Notice>
      )}
      {loading && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5" aria-label="Đang tải" role="status">
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className="aspect-[4/6] animate-pulse rounded-lg bg-rule/50" />
          ))}
        </div>
      )}
      {!loading && result.data && result.data.items.length === 0 &&
        (result.data.updated_on && filtered ? (
          <EmptyState
            title="Không có mẫu khớp bộ lọc"
            body="Thử nới bộ lọc, đổi tab, hoặc bỏ hết lọc."
            action={
              <Button variant="secondary" size="sm" onClick={clearFilters}>
                Bỏ hết lọc
              </Button>
            }
          />
        ) : result.data.updated_on ? (
          <EmptyState
            title={
              <>
                Đang đo <span className="font-mono">{counts?.calibrating ?? 0}</span> mẫu mới
              </>
            }
            body="Cần ít nhất 2 lần quét (cách nhau ≥ 1 ngày) để biết mẫu có đang lên hay không."
            action={
              query.status !== "calibrating" ? (
                <Button variant="secondary" size="sm" onClick={() => update({ status: "calibrating" })}>
                  Xem tab Đang đo
                </Button>
              ) : undefined
            }
          />
        ) : (
          <EmptyState
            title="Chưa có dữ liệu"
            body="Bấm “Quét ngay” trong Cài đặt; tín hiệu xuất hiện sau 2 ngày quét."
            action={
              <ButtonLink href="/settings" variant="primary" size="sm">
                Mở Cài đặt
              </ButtonLink>
            }
          />
        ))}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {result.data?.items.map((item) => <SignalCard key={item.product_id} item={item} onShop={(shop) => update({ shop })} />)}
      </div>

      {total > PAGE_SIZE && (
        <Pager
          offset={offset}
          total={total}
          pageSize={PAGE_SIZE}
          onPrev={() => setQuery((q) => ({ ...q, offset: Math.max(0, offset - PAGE_SIZE) }))}
          onNext={() => setQuery((q) => ({ ...q, offset: offset + PAGE_SIZE }))}
        />
      )}
    </div>
  );
}

function Pager({
  offset,
  total,
  pageSize,
  onPrev,
  onNext,
}: {
  offset: number;
  total: number;
  pageSize: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <nav aria-label="Phân trang" className="mt-8 flex items-center justify-center gap-4 text-sm">
      <Button size="sm" disabled={offset === 0} onClick={onPrev}>
        ← Trước
      </Button>
      <span className="font-mono text-xs text-ink-2">
        {offset + 1}–{Math.min(offset + pageSize, total)} / {total}
      </span>
      <Button size="sm" disabled={offset + pageSize >= total} onClick={onNext}>
        Sau →
      </Button>
    </nav>
  );
}
