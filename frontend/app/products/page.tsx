"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import ProductCard from "@/components/ProductCard";
import SourceHealthBanner from "@/components/SourceHealthBanner";
import { Button, ButtonLink, Checkbox, EmptyState, FilterChip, FilterPanel, FilterRow, Notice, PageHeader, Select } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { api, type ProductQuery, type ProductSort, type ProductType, type Seed } from "@/lib/api";
import { useApi } from "@/lib/useApi";

const PAGE_SIZE = 60;

const SORTS: { value: ProductSort; label: string }[] = [
  { value: "velocity", label: "Tăng trưởng 7 ngày" },
  { value: "reviews", label: "Phổ biến (reviews/lượt xem)" },
  { value: "newest", label: "Mới đăng" },
  { value: "price", label: "Giá thấp → cao" },
];

const TYPES: { value: ProductType | ""; label: string }[] = [
  { value: "", label: "Tất cả loại" },
  { value: "tshirt", label: "T-shirt" },
  { value: "sweatshirt", label: "Sweatshirt" },
  { value: "hoodie", label: "Hoodie" },
];

const AGES: { value: number | ""; label: string }[] = [
  { value: "", label: "Mọi tuổi" },
  { value: 30, label: "Đăng ≤ 30 ngày" },
  { value: 60, label: "Đăng ≤ 60 ngày" },
  { value: 90, label: "Đăng ≤ 90 ngày" },
];

/** One-tap views; clicking an active preset clears its age filter. */
const PRESETS: { label: string; hint: string; patch: Partial<ProductQuery> }[] = [
  { label: "Mẫu mới đang chạy", hint: "Đăng ≤ 30 ngày, xếp theo tăng trưởng 7 ngày", patch: { max_age: 30, sort: "velocity" } },
  { label: "Mới trong 90 ngày", hint: "Đăng ≤ 90 ngày, xếp theo tăng trưởng 7 ngày", patch: { max_age: 90, sort: "velocity" } },
];

export default function ProductsPage() {
  return (
    <Suspense fallback={null}>
      <ProductsView />
    </Suspense>
  );
}

function ProductsView() {
  const params = useSearchParams();
  const paramKeywordId = Number(params.get("keyword_id"));
  const [query, setQuery] = useState<ProductQuery>({
    sort: "velocity",
    limit: PAGE_SIZE,
    offset: 0,
    keyword_id: Number.isInteger(paramKeywordId) && paramKeywordId > 0 ? paramKeywordId : undefined,
  });
  const [seeds, setSeeds] = useState<Seed[]>([]);
  const key = JSON.stringify(query);
  const result = useApi(key, () => api.listProducts(query));
  const loading = result.loading;

  useEffect(() => {
    api.listSeeds().then(setSeeds).catch(() => setSeeds([]));
  }, []);

  const update = (patch: Partial<ProductQuery>) => setQuery((q) => ({ ...q, offset: 0, ...patch }));
  const offset = query.offset ?? 0;
  const total = result.data?.total ?? 0;
  const keywordName =
    query.keyword_id !== undefined ? (seeds.find((s) => s.keyword_id === query.keyword_id)?.keyword ?? `#${query.keyword_id}`) : null;
  const filtered =
    !!query.source || !!query.type || query.keyword_id !== undefined || query.max_age !== undefined || !!query.hide_licensed;
  const clearFilters = () =>
    update({ source: undefined, type: undefined, keyword_id: undefined, max_age: undefined, hide_licensed: undefined });

  return (
    <div>
      <SourceHealthBanner />
      <PageHeader
        meta={result.data && <>{formatNumber(total)} sản phẩm</>}
        title="Bán chạy"
        description="Sản phẩm bán chạy theo từ khoá trên Etsy, xếp theo mức tăng gần đây."
      />

      <FilterPanel className="mb-4">
        <FilterRow label="Sản phẩm">
          <Select
            aria-label="Từ khoá"
            className="max-w-56 truncate"
            value={query.keyword_id ?? ""}
            onChange={(e) => update({ keyword_id: e.target.value ? Number(e.target.value) : undefined })}
          >
            <option value="">Mọi từ khoá</option>
            {seeds.map((s) => (
              <option key={s.id} value={s.keyword_id}>
                {s.keyword}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Loại áo"
            value={query.type ?? ""}
            onChange={(e) => update({ type: (e.target.value || undefined) as ProductType | undefined })}
          >
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
          <Select aria-label="Nguồn" value={query.source ?? ""} onChange={(e) => update({ source: e.target.value || undefined })}>
            <option value="">Tất cả nguồn</option>
            <option value="etsy">Etsy</option>
          </Select>
          <Select
            aria-label="Tuổi mẫu"
            value={query.max_age ?? ""}
            onChange={(e) => update({ max_age: e.target.value ? Number(e.target.value) : undefined })}
          >
            {AGES.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </Select>
        </FilterRow>
        <FilterRow label="Lọc nhanh">
          {PRESETS.map((preset) => {
            const active = Object.entries(preset.patch).every(([k, v]) => query[k as keyof ProductQuery] === v);
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={active}
                title={preset.hint}
                onClick={() => update(active ? { max_age: undefined } : preset.patch)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active ? "border-cyan bg-cyan/10 text-cyan" : "border-rule bg-sheet text-ink hover:border-cyan/40 hover:text-cyan"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </FilterRow>
        <FilterRow label="Hiển thị">
          <Checkbox
            label="Ẩn sản phẩm có bản quyền"
            checked={query.hide_licensed ?? false}
            onChange={(e) => update({ hide_licensed: e.target.checked || undefined })}
          />
        </FilterRow>
        {filtered && (
          <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-3">
            {keywordName && (
              <FilterChip onRemove={() => update({ keyword_id: undefined })} label="Bỏ lọc từ khoá">
                Từ khoá: <span className="font-medium">{keywordName}</span>
              </FilterChip>
            )}
            <Button size="sm" variant="ghost" className="ml-auto text-cyan" onClick={clearFilters}>
              Bỏ hết lọc
            </Button>
          </div>
        )}
      </FilterPanel>

      <div className="mb-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink-2">
          {result.data ? (
            <>
              Hiển thị{" "}
              <span className="font-mono text-ink">
                {result.data.items.length ? `${offset + 1}–${offset + result.data.items.length}` : 0}
              </span>{" "}
              / <span className="font-mono text-ink">{formatNumber(total)}</span> sản phẩm
            </>
          ) : (
            "\u00a0"
          )}
        </p>
        <label className="flex shrink-0 items-center gap-2 text-xs text-ink-2">
          Sắp xếp
          <Select aria-label="Sắp xếp" value={query.sort} onChange={(e) => update({ sort: e.target.value as ProductSort })}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <p className="mb-4 text-xs leading-5 text-ink-2">
        Lượt xem / lượt lưu / đánh giá và mức tăng 7 ngày là chỉ số ước tính (proxy), không phải doanh số thật. Chỉ
        hiển thị shop ở Mỹ. 🔥 Hot = top 10% tăng trưởng trong cùng nguồn và loại áo.
      </p>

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
      {!loading && result.data && result.data.items.length === 0 && filtered && (
        <EmptyState
          title="Không có sản phẩm khớp bộ lọc"
          body="Thử nới bộ lọc hoặc bỏ hết lọc."
          action={
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Bỏ hết lọc
            </Button>
          }
        />
      )}
      {!loading && result.data && result.data.items.length === 0 && !filtered && (
        <EmptyState
          title="Chưa có sản phẩm"
          body={<>Thêm từ khoá trong <Link href="/settings" className="underline">Cài đặt</Link> rồi bấm &quot;Quét ngay&quot;.</>}
          action={
            <ButtonLink href="/settings" variant="primary" size="sm">
              Mở Cài đặt
            </ButtonLink>
          }
        />
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {result.data?.items.map((p) => <ProductCard key={p.id} product={p} />)}
      </div>

      {total > PAGE_SIZE && (
        <nav aria-label="Phân trang" className="mt-8 flex items-center justify-center gap-4 text-sm">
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
