"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import IpBadge from "@/components/IpBadge";
import Sparkline from "@/components/Sparkline";
import { TAG_CHIP } from "@/components/SignalCard";
import { Button, Checkbox, Delta, EmptyState, Meter, MetricGrid, Hint, Notice, PageHeader, Select, Tabs } from "@/components/ui";
import { ApiError, api, type Topic, type TopicPage } from "@/lib/api";
import { formatDay, formatNumber } from "@/lib/format";

type Scope = "all" | "new";
type Sort = "score" | "growth";
type Result = { data?: TopicPage; error?: string };

/** Score 1× (average listing) → 0 dots, 5× and above → 10 dots. */
function meterValue(score: number): number {
  return Math.min(Math.max((score - 1) / 4, 0), 1);
}

function anchor(key: string): string {
  return `topic-${key.replace(/[^a-z0-9]+/gi, "-")}`;
}

export default function TopicsPage() {
  return (
    <Suspense fallback={null}>
      <TopicsView />
    </Suspense>
  );
}

function TopicsView() {
  const focus = useSearchParams().get("key");
  const [result, setResult] = useState<Result | null>(null);
  const [scope, setScope] = useState<Scope>("all");
  const [sort, setSort] = useState<Sort>("score");
  const [hideIp, setHideIp] = useState(false);
  const [watched, setWatched] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api
      .listTopics()
      .then((data) => setResult({ data }))
      .catch((err) => setResult({ error: String(err) }));
    api
      .listSeeds()
      .then((seeds) => setWatched(new Set(seeds.map((s) => s.keyword.toLowerCase()))))
      .catch(() => {});
  }, []);

  const all = useMemo(() => result?.data?.items ?? [], [result]);
  const visible = useMemo(() => {
    const kept = all.filter((t) => !(hideIp && t.ip_level === "red"));
    const scoped = scope === "new" ? kept.filter((t) => t.new) : kept;
    if (sort === "growth") {
      return [...scoped].sort(
        (a, b) => (a.growth === null ? 1 : 0) - (b.growth === null ? 1 : 0) || (b.growth ?? 0) - (a.growth ?? 0),
      );
    }
    return scoped;
  }, [all, hideIp, scope, sort]);
  const counts = useMemo(() => {
    const kept = all.filter((t) => !(hideIp && t.ip_level === "red"));
    return { all: kept.length, new: kept.filter((t) => t.new).length };
  }, [all, hideIp]);

  useEffect(() => {
    if (focus && visible.length) document.getElementById(anchor(focus))?.scrollIntoView({ block: "center" });
  }, [focus, visible.length]);

  async function watch(topic: Topic) {
    try {
      await api.addSeed(topic.key);
      setWatched((w) => new Set(w).add(topic.key.toLowerCase()));
      setMessage(null);
    } catch (err) {
      setMessage(
        err instanceof ApiError && err.status === 409
          ? `"${topic.key}" đã có trong Watchlist.`
          : `Không thêm được "${topic.key}" vào Watchlist: ${String(err)}`,
      );
    }
  }

  const lead = visible.slice(0, 3);
  const rest = visible.slice(3);
  const data = result?.data;

  return (
    <div>
      <PageHeader
        meta={data?.date && <>Dữ liệu ngày {formatDay(data.date)}</>}
        title="Ngách mới nổi"
        description="Mẫu Etsy cùng chủ đề được gom thành ngách. Ngách được lưu nhanh ở nhiều shop cùng lúc là lúc nên làm mẫu, trước khi đông người bán."
      />

      <div className="mb-2 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <Tabs<Scope>
          label="Phạm vi"
          value={scope}
          onChange={setScope}
          items={[
            { value: "all", label: "Tất cả", count: data ? counts.all : null },
            { value: "new", label: "Mới vào tuần này", count: data ? counts.new : null },
          ]}
          className="min-w-0 flex-1"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Checkbox label="Ẩn ngách có nhãn 🔴 thương hiệu" checked={hideIp} onChange={(e) => setHideIp(e.target.checked)} />
          <label className="flex items-center gap-2 text-xs text-ink-2">
            Sắp xếp
            <Select aria-label="Sắp xếp" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="score">Được lưu nhanh nhất</option>
              <option value="growth">Tăng nhiều nhất so với tuần trước</option>
            </Select>
          </label>
        </div>
      </div>

      <details className="group mb-5 text-xs leading-5 text-ink-2">
        <summary className="cursor-pointer list-none text-ink-2 marker:hidden hover:text-ink [&::-webkit-details-marker]:hidden">
          <span className="mr-1 inline-block transition-transform group-open:rotate-90" aria-hidden="true">
            ›
          </span>
          Cách gom và chấm điểm
        </summary>
        <ul className="mt-2 max-w-3xl list-disc space-y-1 pl-5">
          <li>Mỗi tag (bỏ từ chung như shirt, tee, gift, women…) thành một ngách; hai ngách trùng ≥ 60% mẫu được gộp lại.</li>
          <li>Cần ≥ 5 mẫu của ≥ 3 shop, và không mẫu nào chiếm quá nửa lượt lưu tăng: một mẫu viral chưa phải là ngách.</li>
          <li>
            Tốc độ 1× = mẫu trung bình. Ngách ít mẫu bị kéo về mức trung bình, nên điểm cao là đáng tin. Chấm
            đầy = từ 5×.
          </li>
          <li>
            &quot;Mới&quot; = không có trong danh sách 7 ngày trước. Ngưỡng chỉnh trong{" "}
            <span className="font-mono">backend/config/topics.yaml</span>.
          </li>
        </ul>
      </details>

      {message && (
        <Notice tone="error" className="mb-4">
          {message}
        </Notice>
      )}
      {result?.error && (
        <Notice tone="error" title="Không tải được danh sách ngách" className="mb-4">
          <span className="break-all font-mono text-xs">{result.error}</span>
        </Notice>
      )}
      {!result && (
        <div role="status" aria-label="Đang tải">
          <div className="mb-6 grid gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="h-80 animate-pulse rounded-lg bg-rule/40" />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-lg bg-rule/40" />
        </div>
      )}
      {data && visible.length === 0 && (
        <EmptyState
          title={!data.date ? "Chưa có ngách nào" : scope === "new" ? "Tuần này chưa có ngách mới" : "Không còn ngách sau khi lọc"}
          body={
            !data.date
              ? "Ngách được tính sau mỗi lần quét (8:00 và 20:00) và cần vài ngày dữ liệu lượt lưu."
              : scope === "new"
                ? "Xem tab Tất cả, hoặc quay lại sau lần quét tới."
                : "Bỏ chọn “Ẩn ngách dính thương hiệu” để xem cả các ngách đó."
          }
        />
      )}

      {lead.length > 0 && (
        <section aria-label="Ba ngách dẫn đầu" className="mb-6 grid gap-4 md:grid-cols-3">
          {lead.map((t, i) => (
            <LeadCard
              key={t.key}
              topic={t}
              place={i + 1}
              focused={t.key === focus}
              watched={watched.has(t.key.toLowerCase())}
              onWatch={() => watch(t)}
            />
          ))}
        </section>
      )}

      {rest.length > 0 && (
        <section aria-label="Các ngách tiếp theo" className="overflow-hidden rounded-lg border border-rule bg-sheet shadow-card">
          <div className="hidden grid-cols-[2.5rem_minmax(0,1fr)_9rem_6.5rem_7.5rem_12rem] items-center gap-4 border-b border-rule bg-paper/60 px-4 py-2.5 text-xs font-medium text-ink-2 lg:grid">
            <span>#</span>
            <span>Ngách</span>
            <span className="flex items-center gap-1">Tốc độ lưu <Hint term="toc_do" /></span>
            <span className="text-right">Lưu 7 ngày</span>
            <span className="text-right">Số mẫu · shop</span>
            <span className="sr-only">Thao tác</span>
          </div>
          <ol className="divide-y divide-rule">
            {rest.map((t, i) => (
              <TopicRow
                key={t.key}
                topic={t}
                place={i + 4}
                focused={t.key === focus}
                watched={watched.has(t.key.toLowerCase())}
                onWatch={() => watch(t)}
              />
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

type ItemProps = { topic: Topic; place: number; focused: boolean; watched: boolean; onWatch: () => void };

function Badges({ topic: t }: { topic: Topic }) {
  return (
    <>
      {t.new && (
        <span className="inline-flex rounded-md bg-cyan px-1.5 text-[11px] font-semibold leading-[18px] text-white">Mới</span>
      )}
      <IpBadge level={t.ip_level} />
    </>
  );
}

function WatchButton({ watched, onWatch, topic }: { watched: boolean; onWatch: () => void; topic: Topic }) {
  return (
    <Button
      size="sm"
      variant={watched ? "ghost" : "secondary"}
      disabled={watched}
      onClick={onWatch}
      aria-label={watched ? `Đang theo dõi ${topic.key}` : `Theo dõi ${topic.key}`}
    >
      {watched ? "✓ Đang theo dõi" : "+ Theo dõi"}
    </Button>
  );
}

function ResearchLink({ topic }: { topic: Topic }) {
  return (
    <Link
      href={`/niche?keyword=${encodeURIComponent(topic.key)}`}
      className="whitespace-nowrap text-xs font-medium text-cyan hover:underline"
    >
      Phân tích ngách →
    </Link>
  );
}

/** Top-3 card: contact strip of the niche's best listings, then name, speed meter and the numbers behind it. */
function LeadCard({ topic: t, place, focused, watched, onWatch }: ItemProps) {
  return (
    <article
      id={anchor(t.key)}
      className={`flex min-w-0 flex-col overflow-hidden rounded-lg border bg-sheet shadow-card transition-shadow hover:shadow-md ${
        focused ? "border-cyan ring-2 ring-cyan/15" : "border-rule"
      }`}
    >
      <ContactStrip products={t.products.filter((p) => p.image_url).slice(0, 4)} />
      <div className="flex flex-1 flex-col gap-3 px-3 pb-3 pt-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex rounded-md bg-ink/80 px-1.5 font-mono text-[11px] font-semibold leading-[18px] text-white"
              aria-label={`Hạng ${place}`}
            >
              #{place}
            </span>
            <Badges topic={t} />
          </div>
          <h2 className="mt-1.5 truncate text-base font-semibold leading-6 text-ink">
            <Link href={`/topics/${encodeURIComponent(t.key)}`} className="hover:text-cyan">
              {t.key}
            </Link>
          </h2>
          <p className="truncate text-xs text-ink-2">
            {t.aliases.length > 0 ? <>cùng nhóm: {t.aliases.slice(0, 3).join(", ")}</> : "\u00a0"}
          </p>
        </div>

        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="flex items-center gap-1 text-[11px] text-ink-2">
              Tốc độ lưu <Hint term="toc_do" />
            </p>
            <Meter value={meterValue(t.score)} label={`${t.score.toFixed(1)}×`} className="mt-1" />
          </div>
          {t.series.length >= 2 && (
            <span title="Tốc độ theo ngày, 30 ngày">
              <Sparkline values={t.series.map((p) => p.score)} width={84} height={22} />
            </span>
          )}
        </div>
      </div>

      <MetricGrid
        cells={[
          { label: "Lưu 7 ngày", value: `+${formatNumber(Math.round(t.gain_7d))}` },
          { label: "So tuần trước", value: <Delta value={t.growth} /> },
          { label: "Mẫu · shop", value: `${t.listings} · ${t.shops}` },
        ]}
      />
      <div className="flex items-center justify-between gap-2 border-t border-rule px-3 py-2">
        <ResearchLink topic={t} />
        <WatchButton topic={t} watched={watched} onWatch={onWatch} />
      </div>
    </article>
  );
}

const STRIP_COLS = ["", "grid-cols-1", "grid-cols-2", "grid-cols-3", "grid-cols-4"];

/** The niche's best listings side by side; as many columns as there are pictures, nothing when there are none. */
function ContactStrip({ products }: { products: Topic["products"] }) {
  if (products.length === 0) return null;
  return (
    <div className={`grid ${STRIP_COLS[products.length]} gap-px bg-rule`}>
      {products.map((p) => (
        <a
          key={p.id}
          href={p.url}
          target="_blank"
          rel="noopener noreferrer"
          title={p.title}
          className="group/img relative aspect-[4/5] max-h-56 overflow-hidden bg-paper"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={p.image_url ?? ""}
            alt={p.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover/img:scale-105"
          />
        </a>
      ))}
    </div>
  );
}

/** Rank 4+: one scannable line per niche (stacks on small screens). */
function TopicRow({ topic: t, place, focused, watched, onWatch }: ItemProps) {
  return (
    <li
      id={anchor(t.key)}
      className={`grid grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 lg:gap-x-4 lg:grid-cols-[2.5rem_minmax(0,1fr)_9rem_6.5rem_7.5rem_12rem] ${
        focused ? "bg-cyan/5" : "hover:bg-paper/50"
      }`}
    >
      <span className="font-mono text-sm tabular-nums text-ink-2">{place}</span>

      <div className="flex min-w-0 items-center gap-3">
        <div className="flex shrink-0 -space-x-2">
          {t.products.slice(0, 3).map((p) =>
            p.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={p.id}
                src={p.image_url}
                alt=""
                loading="lazy"
                className="size-9 rounded-md border-2 border-sheet bg-paper object-cover"
              />
            ) : null,
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link href={`/topics/${encodeURIComponent(t.key)}`} className="truncate text-sm font-semibold text-ink hover:text-cyan">
              {t.key}
            </Link>
            <Badges topic={t} />
          </div>
          {t.aliases.length > 0 && (
            <div className="mt-0.5 flex flex-wrap gap-1">
              {t.aliases.slice(0, 2).map((a) => (
                <span key={a} className={`${TAG_CHIP} py-0`}>
                  {a}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Numbers: one wrapped line on small screens, columns on large ones. */}
      <div className="col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[13px] lg:contents">
        <Meter value={meterValue(t.score)} size="sm" label={`${t.score.toFixed(1)}×`} />
        <span className="text-right lg:block">
          <span className="text-ink">+{formatNumber(Math.round(t.gain_7d))}</span>
          {t.growth !== null && (
            <>
              {" "}
              <Delta value={t.growth} className="text-[11px]" />
            </>
          )}
        </span>
        <span className="text-right text-ink-2 lg:block">
          {t.listings} mẫu · {t.shops} shop
        </span>
      </div>

      <div className="col-start-2 flex items-center justify-between gap-3 lg:col-start-auto lg:justify-end">
        <span className="lg:hidden">
          <ResearchLink topic={t} />
        </span>
        <span className="hidden lg:inline">
          <Link
            href={`/niche?keyword=${encodeURIComponent(t.key)}`}
            className="mr-2 text-xs font-medium text-cyan hover:underline"
            aria-label={`Phân tích ngách ${t.key}`}
          >
            Phân tích
          </Link>
        </span>
        <WatchButton topic={t} watched={watched} onWatch={onWatch} />
      </div>
    </li>
  );
}
