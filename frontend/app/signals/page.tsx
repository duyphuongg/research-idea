"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import SignalCard from "@/components/SignalCard";
import { Button, ButtonLink, EmptyState, Hint, Notice, PageHeader, Select, Tabs } from "@/components/ui";
import { api, type HotTag, type SignalQuery, type SignalSort, type Seed } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { formatDay } from "@/lib/format";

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
    limit: PAGE_SIZE,
    offset: 0,
  });
  const [seeds, setSeeds] = useState<Seed[]>([]);
  const [hotTags, setHotTags] = useState<HotTag[]>([]);
  const key = JSON.stringify(query);
  const result = useApi(key, () => api.listSignals(query));
  const loading = result.loading;

  useEffect(() => {
    api.listSeeds().then(setSeeds).catch(() => setSeeds([]));
    api.hotTags(15).then(setHotTags).catch(() => setHotTags([]));
  }, []);

  // Keep the filters (not the page offset) in the URL so a view is shareable and deep-linkable.
  useEffect(() => {
    const next = new URLSearchParams();
    if (query.keyword) next.set("keyword", query.keyword);
    if (query.status && query.status !== "signals") next.set("status", query.status);
    if (query.sort && query.sort !== "speed") next.set("sort", query.sort);
    if (query.max_age) next.set("max_age", String(query.max_age));
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [query.keyword, query.status, query.sort, query.max_age, pathname, router]);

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

  const updatedOn = result.data?.updated_on;
  const tabs = TABS.map((t) => ({ value: t.value, label: t.label, count: tabCount(t.value) }));

  return (
    <div>
      <PageHeader
        meta={updatedOn && <>Dữ liệu ngày {formatDay(updatedOn)}</>}
        title="Mẫu Etsy đang lên"
        description="Mẫu áo mới đăng (≤ 45 ngày) của shop ở Mỹ đang được khách bấm lưu nhanh — dấu hiệu sớm của mẫu sắp bán chạy."
        actions={
          <>
            <Select
              size="md"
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
              size="md"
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
            <Select aria-label="Sắp xếp" value={query.sort} onChange={(e) => update({ sort: e.target.value as SignalSort })}>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  Sắp xếp: {s.label}
                </option>
              ))}
            </Select>
          </>
        }
      />

      <Tabs
        label="Trạng thái tín hiệu"
        items={tabs}
        value={query.status ?? "signals"}
        onChange={(v) => update({ status: v })}
        className="mb-3"
      />
      {query.keyword && (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-ink">
          <span className="text-ink-2">Lọc theo từ khoá:</span>
          <span className="font-medium">{query.keyword}</span>
          <Button size="sm" variant="ghost" onClick={() => update({ keyword: undefined })}>
            Bỏ lọc
          </Button>
        </p>
      )}
      {hotTags.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-ink">Tag hot trong mẫu đang lên và bán ổn định</span>
          {hotTags.map((t) => (
            <Link
              key={t.tag}
              href={`/tools?tool=research&tag=${encodeURIComponent(t.tag)}`}
              className="inline-flex items-center gap-1 rounded-full border border-rule bg-sheet px-2 py-0.5 text-xs text-ink hover:border-ink-2"
              title={`${t.hot_listings} mẫu đang lên dùng tag này — bấm để nghiên cứu`}
            >
              {t.tag}
              <span className="font-mono text-[11px] text-ink-2">{t.hot_listings}</span>
            </Link>
          ))}
        </div>
      )}
      {result.data && result.data.missing_days.length > 0 && (
        <Notice tone="warn" title="Có ngày app không quét" className="mb-4">
          Không có dữ liệu ngày {result.data.missing_days.map((d) => formatDay(d).slice(0, 5)).join(", ")}. Lượt lưu
          mỗi ngày quanh những ngày đó được chia đều nên kém chính xác hơn.
        </Notice>
      )}
      <ul className="mb-5 flex flex-wrap gap-x-5 gap-y-1 text-xs leading-5 text-ink-2">
        <li className="inline-flex items-center gap-1">
          Số to = lượt lưu mỗi ngày <Hint term="tang_deu" />
        </li>
        <li className="inline-flex items-center gap-1">
          Mới bứt phá <Hint term="bung_no" />
        </li>
        <li className="inline-flex items-center gap-1">
          Tăng đều <Hint term="tang_deu_status" />
        </li>
        <li className="inline-flex items-center gap-1">
          Bán ổn định <Hint term="da_chin" />
        </li>
        <li>Lượt lưu là tín hiệu khách quan tâm, không phải số đơn bán.</li>
      </ul>

      {result.error && !loading && (
        <Notice tone="error" title="Không tải được dữ liệu" className="mb-4">
          <span className="break-all font-mono text-xs">{result.error}</span>
        </Notice>
      )}
      {loading && <p className="py-6 text-sm text-ink-2">Đang tải…</p>}
      {!loading && result.data && result.data.items.length === 0 &&
        (result.data.updated_on ? (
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
        {result.data?.items.map((item) => <SignalCard key={item.product_id} item={item} />)}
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
