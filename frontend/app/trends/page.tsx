"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import CompetitionBadge from "@/components/CompetitionBadge";
import IpBadge from "@/components/IpBadge";
import Sparkline from "@/components/Sparkline";
import SourceHealthBanner from "@/components/SourceHealthBanner";
import WorkMenu, { WorkChip } from "@/components/WorkMenu";
import {
  Button,
  ButtonLink,
  Card,
  Checkbox,
  Delta,
  EmptyState,
  FilterChip,
  FilterPanel,
  FilterRow,
  Meter,
  Hint,
  Notice,
  PageHeader,
  Select,
  Tabs,
} from "@/components/ui";
import { ApiError, api, type TrendQuery } from "@/lib/api";
import { ipLevelsFor } from "@/lib/ip";
import { useApi } from "@/lib/useApi";
import { formatDay, formatInt, formatNumber, SOURCE_LABEL } from "@/lib/format";

type SortTab = "score" | "opportunity";

const TH = "whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium text-ink-2 max-md:px-2";
const TD = "px-4 py-3 align-middle max-md:px-2";
/** Columns that only fit on wider screens; on phones the row keeps rank, keyword, score and the menu. */
const WIDE = "max-md:hidden";

export default function TrendsPage() {
  return (
    <Suspense fallback={null}>
      <TrendRadarPage />
    </Suspense>
  );
}

function TrendRadarPage() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const toPinterest = search.get("view") === "pinterest"; // old tab link
  const [baseQuery, setQuery] = useState<TrendQuery>({ pod_only: true, limit: 100 });
  const query: TrendQuery = { ...baseQuery, source: search.get("source") || undefined };
  useEffect(() => {
    if (toPinterest) router.replace("/pinterest");
  }, [toPinterest, router]);

  function setSource(source: string) {
    router.replace(source ? `${pathname}?source=${encodeURIComponent(source)}` : pathname, { scroll: false });
  }
  const [tick, setTick] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const key = `${JSON.stringify(query)}#${tick}`;
  const result = useApi(toPinterest ? null : key, async () => {
    const page = await api.listTrends(query);
    return { page, ip: await ipLevelsFor(page.items.map((t) => t.keyword)).catch(() => undefined) };
  });
  const loading = result.loading;

  async function follow(keyword: string) {
    try {
      await api.addSeed(keyword);
      setMessage(`Đã thêm "${keyword}" vào Watchlist. Lần quét tới sẽ lấy mẫu Etsy (shop Mỹ) cho từ khoá này.`);
      setTick((t) => t + 1);
    } catch (err) {
      setMessage(err instanceof ApiError && err.status === 409 ? `"${keyword}" đã có trong Watchlist.` : String(err));
    }
  }

  const items = result.data?.page.items ?? [];
  const sort: SortTab = query.sort === "opportunity" ? "opportunity" : "score";

  return (
    <div>
      <PageHeader
        meta={result.data?.page.date && <>Dữ liệu ngày {formatDay(result.data.page.date)}</>}
        title="Từ khoá đang lên"
        description="Từ khoá người Mỹ đang tìm nhiều hơn trên Etsy, Google và Pinterest. Chọn từ khoá để phân tích ngách rồi làm mẫu."
      />
      <SourceHealthBanner />


      <FilterPanel className="mb-4">
        <FilterRow label="Nguồn">
          <Select aria-label="Nguồn dữ liệu" value={query.source ?? ""} onChange={(e) => setSource(e.target.value)}>
            <option value="">Mọi nguồn</option>
            {Object.entries(SOURCE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Loại từ khoá"
            value={query.origin ?? ""}
            onChange={(e) => setQuery((q) => ({ ...q, origin: (e.target.value || undefined) as TrendQuery["origin"] }))}
          >
            <option value="">Mọi từ khoá</option>
            <option value="seed">Từ khoá trong Watchlist</option>
            <option value="discovered">Từ khoá app tự tìm ra</option>
          </Select>
        </FilterRow>
        <FilterRow label="Hiển thị">
          <span className="inline-flex items-center gap-1.5">
            <Checkbox
              label="Chỉ từ khoá về áo"
              checked={query.pod_only ?? true}
              onChange={(e) => setQuery((q) => ({ ...q, pod_only: e.target.checked }))}
            />
            <Hint term="chi_pod" />
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Checkbox
              label="Gộp từ cùng ý"
              checked={query.group ?? true}
              onChange={(e) => setQuery((q) => ({ ...q, group: e.target.checked }))}
            />
            <Hint term="gop_y" />
          </span>
        </FilterRow>
        {(query.source || query.origin) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-3">
            {query.source && (
              <FilterChip onRemove={() => setSource("")} label="Bỏ lọc nguồn">
                Nguồn: <span className="font-medium">{SOURCE_LABEL[query.source] ?? query.source}</span>
              </FilterChip>
            )}
            {query.origin && (
              <FilterChip onRemove={() => setQuery((q) => ({ ...q, origin: undefined }))} label="Bỏ lọc loại từ khoá">
                {query.origin === "seed" ? "Trong Watchlist" : "App tự tìm ra"}
              </FilterChip>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-cyan"
              onClick={() => {
                setQuery((q) => ({ ...q, origin: undefined }));
                if (query.source) setSource("");
              }}
            >
              Bỏ hết lọc
            </Button>
          </div>
        )}
      </FilterPanel>

      <div className="mb-2 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <Tabs<SortTab>
          label="Cách xếp hạng"
          items={[
            { value: "score", label: "Đang lên mạnh" },
            { value: "opportunity", label: "Cơ hội tốt (ít đối thủ)" },
          ]}
          value={sort}
          onChange={(v) => setQuery((q) => ({ ...q, sort: v === "score" ? undefined : v }))}
          className="min-w-0 flex-1"
        />
      </div>
      <p className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
        {result.data && (
          <span>
            <span className="font-mono text-ink">{formatNumber(items.length)}</span> từ khoá
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          {sort === "opportunity" ? "Cơ hội" : "Điểm"} trên thang 0–100
          <Hint term={sort === "opportunity" ? "co_hoi" : "diem"} />
        </span>
      </p>

      {message && (
        <Notice tone="info" className="mb-4">
          {message}
        </Notice>
      )}
      {result.error && !loading && (
        <Notice tone="error" title="Không tải được dữ liệu" className="mb-4">
          <span className="font-mono text-xs">{result.error}</span>
        </Notice>
      )}
      {loading && (
        <Card padded={false} className="mb-4 divide-y divide-rule" role="status" aria-label="Đang tải">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 px-4 py-3.5">
              <div className="h-3 w-6 animate-pulse rounded bg-rule/40" />
              <div className="h-3.5 flex-1 animate-pulse rounded bg-rule/40" />
              <div className="h-3 w-20 animate-pulse rounded bg-rule/40" />
            </div>
          ))}
        </Card>
      )}
      {!loading && result.data && items.length === 0 && (
        <EmptyState
          title="Chưa có từ khoá nào được chấm điểm"
          body="Thêm từ khoá vào Watchlist trong Cài đặt rồi bấm “Quét ngay”."
          action={
            <ButtonLink href="/settings" variant="primary">
              Mở Cài đặt
            </ButtonLink>
          }
        />
      )}

      {items.length > 0 && (
        <Card padded={false} className="relative overflow-x-auto">
          <table className="w-full text-sm md:min-w-[760px]">
            <thead>
              <tr className="border-b border-rule bg-paper/60">
                <th className={`${TH} w-12 text-right max-md:px-2`}>#</th>
                <th className={TH}>Từ khoá</th>
                <th className={TH}>
                  <span className="inline-flex items-center gap-1">
                    {sort === "opportunity" ? "Cơ hội" : "Điểm"} <Hint term={sort === "opportunity" ? "co_hoi" : "diem"} />
                  </span>
                </th>
                <th className={`${TH} ${WIDE}`}>
                  <span className="inline-flex items-center gap-1">
                    Đối thủ trên Etsy <Hint term="canh_tranh" />
                  </span>
                </th>
                <th className={`${TH} ${WIDE} text-right`}>So với tuần trước</th>
                <th className={`${TH} ${WIDE}`}>30 ngày</th>
                <th className={TH}>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => {
                const main = sort === "opportunity" ? item.opportunity ?? null : item.score;
                return (
                  <tr key={item.keyword_id} className="border-b border-rule last:border-0 hover:bg-paper/50">
                    <td className={`${TD} text-right font-mono text-xs text-ink-2 max-md:px-2`}>{index + 1}</td>
                    <td className={TD}>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/trends/${item.keyword_id}`}
                          className="font-semibold text-ink underline-offset-2 hover:underline"
                        >
                          {item.keyword}
                        </Link>
                        {item.is_new && (
                          <span className="rounded bg-yellow/20 px-1.5 text-[11px] font-medium leading-4 text-ink">
                            Mới
                          </span>
                        )}
                        <IpBadge level={result.data?.ip?.get(item.keyword)} />
                        <WorkChip kind="keyword" id={item.keyword_id} />
                      </span>
                      <span className="mt-0.5 block text-xs text-ink-2">
                        {item.is_seed ? "Trong Watchlist" : "App tự tìm ra"}
                        {item.sources_rising > 0 && <>, {item.sources_rising} nguồn đang tăng</>}
                      </span>
                      {item.variants && item.variants.length > 0 && (
                        <span className="mt-0.5 block text-xs text-ink-2" title={item.variants.join(", ")}>
                          Cùng ý: {item.variants.slice(0, 3).join(", ")}
                          {item.variants.length > 3 && <> và {item.variants.length - 3} từ khác</>}
                        </span>
                      )}
                      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2 md:hidden">
                        <span>
                          Đối thủ{" "}
                          <span className="font-mono text-ink">
                            {item.listing_count !== undefined && item.listing_count !== null ? formatNumber(item.listing_count) : "—"}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          Tuần trước <Delta value={item.growth} />
                        </span>
                      </span>
                    </td>
                    <td className={TD}>
                      {main === null ? (
                        <span className="font-mono text-xs text-ink-2">—</span>
                      ) : (
                        <Meter value={main / 100} size="sm" label={String(Math.round(main))} />
                      )}
                    </td>
                    <td className={`${TD} ${WIDE}`}>
                      {item.listing_count !== undefined && item.listing_count !== null ? (
                        <span className="inline-flex items-center gap-2 whitespace-nowrap">
                          <span
                            className="font-mono text-xs text-ink"
                            title={`${formatInt(item.listing_count)} mẫu trên Etsy khi tìm “${item.keyword} shirt”`}
                          >
                            {formatNumber(item.listing_count)}
                          </span>
                          {item.competition_level && <CompetitionBadge level={item.competition_level} />}
                        </span>
                      ) : (
                        <span className="font-mono text-xs text-ink-2">—</span>
                      )}
                    </td>
                    <td className={`${TD} ${WIDE} text-right text-sm tabular-nums`}>
                      <Delta value={item.growth} />
                    </td>
                    <td className={`${TD} ${WIDE}`}>
                      <Sparkline values={item.sparkline} />
                    </td>
                    <td className={`${TD} w-12 text-right`}>
                      <WorkMenu
                        kind="keyword"
                        id={item.keyword_id}
                        title={item.keyword}
                        actions={[
                          { label: "Xem chi tiết", onSelect: () => router.push(`/trends/${item.keyword_id}`) },
                          {
                            label: "Phân tích ngách",
                            onSelect: () => router.push(`/niche?keyword=${encodeURIComponent(item.keyword)}`),
                          },
                          ...(item.is_seed
                            ? []
                            : [{ label: "Thêm vào Watchlist", onSelect: () => void follow(item.keyword) }]),
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
