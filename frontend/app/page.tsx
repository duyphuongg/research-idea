"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import IpBadge from "@/components/IpBadge";
import { CARD_CLASS, SignalPill, signalSpeed } from "@/components/SignalCard";
import { Pace, ShopIcon } from "@/components/ShopBits";
import WorkMenu, { WorkChip } from "@/components/WorkMenu";
import SourceHealthBanner from "@/components/SourceHealthBanner";
import { Card, Hint, Notice, PageHeader, Section, StatTile, StatusBadge } from "@/components/ui";
import {
  ApiError,
  api,
  type CalendarEvent,
  type CalendarPage,
  type Competitor,
  type IpCheckResult,
  type Shop,
  type SignalItem,
  type Topic,
  type TrendItem,
  type WorkItem,
} from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { formatDay, formatGrowth, formatInt, formatNumber, formatPrice } from "@/lib/format";

/**
 * "Hôm nay": the few things worth acting on after the latest scan, each with a plain reason, linking to the
 * full page. Every block loads on its own, so one slow or failing source does not blank the page.
 */

type Load<T> = { data?: T; error?: string };

/** Load once on mount; one hook per block, so each block fails or waits on its own. */
function useLoad<T>(fetch: () => Promise<T>): Load<T> {
  const { data, error } = useApi("once", fetch);
  return { data, error };
}

const PHASE_RANK: Record<CalendarEvent["phase"], number> = {
  push: 0,
  launch: 1,
  design: 2,
  cutoff: 3,
  peak: 4,
  upcoming: 5,
  after: 6,
};

/** The event that needs work now: the most urgent phase, then the soonest. */
function nextEvent(page: CalendarPage): CalendarEvent | null {
  const open = page.events.filter(
    (e) => e.phase !== "after" && !(e.phase === "peak" && (e.order_by === null || e.order_by < page.today)),
  );
  // Awareness months are side themes: the hero shows a buying moment (holiday, occasion, sale) when there is one.
  open.sort(
    (a, b) =>
      Number(a.type === "awareness") - Number(b.type === "awareness") ||
      PHASE_RANK[a.phase] - PHASE_RANK[b.phase] ||
      a.start.localeCompare(b.start),
  );
  return open[0] ?? null;
}

type WithIp<T> = T & { ip?: IpCheckResult };

/** Breakouts first, topped up with steady growers, fastest first. */
async function loadSignals(): Promise<SignalItem[]> {
  const [hot, steady] = await Promise.all([
    api.listSignals({ status: "super_breakout", sort: "speed", limit: 8 }),
    api.listSignals({ status: "steady_grower", sort: "speed", limit: 8 }),
  ]);
  return [...hot.items, ...steady.items].slice(0, 8);
}

/** Attaches the IP check to each item (label only — nothing is hidden); items stay as-is if the check fails. */
async function withIp<T>(items: T[], text: (item: T) => string): Promise<WithIp<T>[]> {
  if (items.length === 0) return [];
  try {
    const { results } = await api.checkIp(items.map(text));
    return items.map((item, i) => ({ ...item, ip: results[i] }));
  } catch {
    return items.map((item) => ({ ...item, ip: undefined }));
  }
}

/** Keywords people already buy shirts for (≥ 100 Etsy listings), best opportunity first. */
const MIN_PROVEN_LISTINGS = 100;
async function loadTrends(): Promise<{ items: WithIp<TrendItem>[] }> {
  const page = await api.listTrends({ pod_only: true, sort: "opportunity", limit: 80 });
  const proven = page.items.filter((t) => (t.listing_count ?? 0) >= MIN_PROVEN_LISTINGS);
  return { items: await withIp(proven.slice(0, 6), (t) => t.keyword) };
}

/** Shops already selling (≥ 30 orders a week) whose orders grew vs the week before, busiest first. */
async function loadShops(): Promise<{ items: Shop[] }> {
  const page = await api.listShops({ sort: "sales_7d", order: "desc", limit: 60 });
  return { items: page.items.filter((s) => (s.sales_7d?.value ?? 0) >= 30 && (s.pace ?? 0) >= 1.2).slice(0, 5) };
}

function trendReason(t: TrendItem): string {
  const parts: string[] = [];
  if (t.growth !== null && t.growth > 0) parts.push(`tăng ${formatGrowth(t.growth)} so với tuần trước`);
  const n = formatNumber(t.listing_count ?? null);
  if (t.competition_level === "low") parts.push(`ít đối thủ (${n} mẫu trên Etsy)`);
  else if (t.competition_level === "medium") parts.push(`đối thủ vừa phải (${n} mẫu trên Etsy)`);
  else if (t.competition_level === "high") parts.push(`đông đối thủ (${n} mẫu trên Etsy)`);
  if (t.is_new) parts.push("mới xuất hiện tuần này");
  if (t.sources_rising >= 2) parts.push(`${t.sources_rising} nguồn cùng tăng`);
  const text = parts.join(", ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) + "." : "Điểm thị trường cao.";
}

export default function TodayPage() {
  const calendar = useLoad(() => api.getCalendar(120));
  const signals = useLoad(loadSignals);
  const trends = useLoad(loadTrends);
  const topics = useLoad(() => api.listTopics({ sort: "score" }));
  const shops = useLoad(loadShops);
  const unread = useLoad(() => api.unreadAlerts());
  const work = useLoad(() => api.listWork());
  const competitors = useLoad(() => api.listCompetitors());

  const event = calendar.data ? nextEvent(calendar.data) : null;

  return (
    <div>
      <PageHeader
        title="Tổng quan"
        description="Những việc đáng làm nhất sau lần quét mới nhất. Bấm vào từng mục để xem đầy đủ."
        meta={calendar.data && <>Ngày {formatDay(calendar.data.today)}</>}
      />
      <SourceHealthBanner />

      <Inbox unread={unread} work={work} competitors={competitors} />
      <Deadline event={event} />

      <div className="mt-8 space-y-8">
        <Section
          id="today-signals"
          title={
            <span className="inline-flex items-center gap-1.5">
              Mẫu áo Etsy đang được lưu nhanh <Hint term="luu" />
            </span>
          }
          aside={<SeeAll href="/signals" />}
        >
          <Signals load={signals} />
        </Section>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Section id="today-trends" title="Từ khoá nên làm mẫu" aside={<SeeAll href="/trends" />}>
            <Trends load={trends} />
          </Section>
          <div className="space-y-8">
            <Section id="today-topics" title="Ngách mới nổi" aside={<SeeAll href="/topics" />}>
              <Topics load={topics} />
            </Section>
            <Section
              id="today-shops"
              title={
                <span className="inline-flex items-center gap-1.5">
                  Shop Etsy đang bán nhanh lên <Hint term="nhip" />
                </span>
              }
              aside={<SeeAll href="/shops" />}
            >
              <Shops load={shops} />
            </Section>
          </div>
        </div>
      </div>
    </div>
  );
}

function SeeAll({ href, children = "Xem tất cả" }: { href: string; children?: ReactNode }) {
  return (
    <Link href={href} className="text-sm font-medium text-cyan hover:underline">
      {children} →
    </Link>
  );
}

function Failed({ error }: { error: string }) {
  return <Notice tone="error">Không tải được: {error}</Notice>;
}

/** Empty block: a quiet white panel with one line of text (and an optional link). */
function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-rule bg-sheet px-4 py-6 text-center text-sm text-ink-2">{children}</div>;
}

/** Skeleton rows inside a white card while a block loads. */
function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <Card padded={false} className="divide-y divide-rule" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <div className="size-9 shrink-0 animate-pulse rounded-lg bg-rule/50" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-2/5 animate-pulse rounded bg-rule/50" />
            <div className="h-3 w-4/5 animate-pulse rounded bg-rule/40" />
          </div>
        </div>
      ))}
    </Card>
  );
}

/* ── Season deadline a POD seller works against ── */

function Deadline({ event }: { event: CalendarEvent | null }) {
  if (!event) return null;
  const live = event.days_until <= 0;
  return (
    <Link
      href="/calendar"
      className="group mt-4 flex flex-col gap-4 rounded-lg border border-rule bg-sheet p-4 shadow-card transition-colors hover:border-cyan/40 sm:flex-row sm:items-center sm:gap-6 sm:p-5"
    >
      <div className="flex shrink-0 items-baseline gap-2 sm:w-28 sm:flex-col sm:items-center sm:gap-0 sm:border-r sm:border-rule sm:pr-6">
        {live ? (
          <span className="text-lg font-semibold leading-tight text-cyan">Đang diễn ra</span>
        ) : (
          <>
            <span className="font-mono text-4xl font-semibold leading-none tracking-tight text-cyan">{event.days_until}</span>
            <span className="text-sm text-ink-2">ngày nữa</span>
          </>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-medium text-ink-2">Mùa vụ sắp tới</p>
          <StatusBadge kind="phase" status={event.phase} />
        </div>
        <h2 className="mt-0.5 text-lg font-semibold leading-snug text-ink">{event.name}</h2>
        <p className="mt-1 max-w-[80ch] text-sm leading-6 text-ink-2">{event.advice}</p>
        <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <DeadlineDate label="Đăng mẫu trước" iso={event.launch_by} />
          <DeadlineDate label="Chạy quảng cáo từ" iso={event.push_from} />
          {event.ship_by && <DeadlineDate label="Gửi hàng trước" iso={event.ship_by} />}
        </dl>
      </div>
      <span className="shrink-0 text-sm font-medium text-cyan group-hover:underline">Xem lịch mùa vụ →</span>
    </Link>
  );
}

function DeadlineDate({ label, iso }: { label: string; iso: string }) {
  if (iso < new Date().toISOString().slice(0, 10)) return null; // already passed: nothing to act on
  return (
    <div className="flex gap-1.5">
      <dt className="text-ink-2">{label}</dt>
      <dd className="font-mono font-medium text-ink">{formatDay(iso).slice(0, 5)}</dd>
    </div>
  );
}

/* ── What is waiting for the user: one row of stat tiles ── */

function TileValue({ value, loading }: { value: ReactNode; loading: boolean }) {
  if (loading) return <span className="inline-block h-7 w-12 animate-pulse rounded bg-rule/50 align-middle" aria-label="Đang tải" />;
  return <>{value}</>;
}

function Inbox({
  unread,
  work,
  competitors,
}: {
  unread: Load<{ unread: number }>;
  work: Load<WorkItem[]>;
  competitors: Load<Competitor[]>;
}) {
  const designing = work.data?.filter((w) => w.status === "designing").length;
  const ideas = work.data?.filter((w) => w.status === "idea").length;
  const hasCompetitors = !!competitors.data && competitors.data.length > 0;
  const shopifyNew = hasCompetitors ? competitors.data!.reduce((sum, c) => sum + c.new_count, 0) : undefined;
  const failed = "Không tải được";
  const count = (n: number | undefined, l: Load<unknown>) => (
    <TileValue loading={!l.data && !l.error} value={n !== undefined ? formatInt(n) : "—"} />
  );

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile
        href="/alerts"
        label="Tin mới chưa đọc"
        value={count(unread.data?.unread, unread)}
        sub={unread.error ? failed : unread.data ? (unread.data.unread ? "Sau lần quét gần nhất" : "Đã đọc hết") : undefined}
      />
      <StatTile
        href="/work"
        label="Mẫu đang thiết kế"
        value={count(designing, work)}
        sub={work.error ? failed : work.data ? "Trong Việc của tôi" : undefined}
      />
      <StatTile
        href="/work"
        label="Ý tưởng chờ làm"
        value={count(ideas, work)}
        sub={work.error ? failed : work.data ? "Chưa bắt đầu thiết kế" : undefined}
      />
      <StatTile
        href="/competitors"
        label="Mẫu mới đối thủ Shopify"
        value={count(shopifyNew, competitors)}
        sub={
          competitors.error
            ? failed
            : competitors.data
              ? hasCompetitors
                ? `Từ ${competitors.data.length} shop đang theo dõi`
                : "Chưa theo dõi shop nào"
              : undefined
        }
      />
    </div>
  );
}

/* ── Fast-saved Etsy listings ── */

const SIGNAL_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8";

function Signals({ load }: { load: Load<SignalItem[]> }) {
  if (load.error) return <Failed error={load.error} />;
  if (!load.data)
    return (
      <div className={SIGNAL_GRID} aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className={`aspect-[4/6] animate-pulse rounded-lg bg-rule/50 ${i >= 4 ? "hidden sm:block" : ""}`} />
        ))}
      </div>
    );
  if (load.data.length === 0)
    return (
      <Empty>
        Chưa có mẫu nào đang lên rõ. Mẫu mới phát hiện cần 1–2 lần quét để đo tốc độ.{" "}
        <Link href="/signals?status=calibrating" className="font-medium text-cyan hover:underline">
          Xem mẫu đang đo
        </Link>
      </Empty>
    );
  return (
    <ul className={SIGNAL_GRID}>
      {load.data.map((s, i) => (
        <li key={s.product_id} className={`min-w-0 ${i >= 4 ? "hidden sm:block" : ""}`}>
          <a href={s.url} target="_blank" rel="noreferrer" className={`${CARD_CLASS} h-full`}>
            <div className="relative aspect-[4/5] overflow-hidden bg-paper">
              {s.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
              )}
              <span className="absolute left-1.5 top-1.5 flex flex-col items-start gap-1">
                <SignalPill status={s.status} />
                {s.ip_level !== "green" && (
                  <span className="inline-flex rounded-full bg-sheet">
                    <IpBadge level={s.ip_level} />
                  </span>
                )}
              </span>
            </div>
            <div className="flex flex-1 flex-col gap-1 px-2.5 pb-2.5 pt-2">
              <p className="font-mono leading-none">
                <span className="text-base font-semibold tracking-tight text-ink">+{formatNumber(signalSpeed(s))}</span>
                <span className="ml-1 text-[11px] text-ink-2">lưu/ngày</span>
              </p>
              <p className="line-clamp-2 text-xs leading-4 text-ink group-hover:text-cyan" title={s.title}>
                {s.title}
              </p>
              <p className="mt-auto flex justify-between gap-2 text-[11px] leading-4 text-ink-2">
                <span>{s.age_days !== null ? `${s.age_days} ngày` : "—"}</span>
                <span className="font-mono">{formatPrice(s.price, s.currency)}</span>
              </p>
            </div>
          </a>
        </li>
      ))}
    </ul>
  );
}

/* ── Keywords worth a design ── */

function Trends({ load }: { load: Load<{ items: WithIp<TrendItem>[] }> }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  if (load.error) return <Failed error={load.error} />;
  if (!load.data) return <Loading rows={5} />;
  if (load.data.items.length === 0) return <Empty>Chưa có dữ liệu từ khoá.</Empty>;

  async function follow(keyword: string) {
    try {
      await api.addSeed(keyword);
      setMessage(`Đã thêm "${keyword}" vào Watchlist.`);
    } catch (err) {
      setMessage(err instanceof ApiError && err.status === 409 ? `"${keyword}" đã có trong Watchlist.` : String(err));
    }
  }

  return (
    <div>
      {message && (
        <Notice tone="info" className="mb-3">
          {message}
        </Notice>
      )}
      {/* No overflow-hidden here: the row menus open outside the card. */}
      <Card padded={false}>
        <ol className="divide-y divide-rule">
          {load.data.items.map((t) => (
            <li key={t.keyword_id} className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-paper/50">
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-cyan/10 font-mono text-sm font-semibold text-cyan"
                title="Điểm cơ hội 0–100"
              >
                {t.opportunity !== null && t.opportunity !== undefined ? Math.round(t.opportunity) : Math.round(t.score)}
              </span>
              <div className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <Link href={`/trends/${t.keyword_id}`} className="font-semibold text-ink hover:text-cyan hover:underline">
                    {t.keyword}
                  </Link>
                  <IpBadge level={t.ip?.level} hits={t.ip?.hits} />
                  <WorkChip kind="keyword" id={t.keyword_id} />
                </span>
                <p className="mt-0.5 text-[13px] leading-5 text-ink-2">{trendReason(t)}</p>
              </div>
              <WorkMenu
                kind="keyword"
                id={t.keyword_id}
                title={t.keyword}
                actions={[
                  { label: "Xem chi tiết", onSelect: () => router.push(`/trends/${t.keyword_id}`) },
                  {
                    label: "Phân tích ngách",
                    onSelect: () => router.push(`/niche?keyword=${encodeURIComponent(t.keyword)}`),
                  },
                  ...(t.is_seed ? [] : [{ label: "Thêm vào Watchlist", onSelect: () => void follow(t.keyword) }]),
                ]}
              />
            </li>
          ))}
        </ol>
      </Card>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-2">
        Số bên trái là điểm cơ hội 0–100 <Hint term="co_hoi" />
      </p>
    </div>
  );
}

/* ── New niches ── */

function Topics({ load }: { load: Load<{ items: Topic[] }> }) {
  if (load.error) return <Failed error={load.error} />;
  if (!load.data) return <Loading rows={4} />;
  const items = load.data.items.slice(0, 4);
  if (items.length === 0) return <Empty>Chưa có ngách nào nổi lên.</Empty>;
  return (
    <Card padded={false} className="overflow-hidden">
      <ul className="divide-y divide-rule">
        {items.map((t) => (
          <li key={t.key}>
            <Link
              href={`/topics/${encodeURIComponent(t.key)}`}
              className="group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-paper/50"
            >
              <span className="flex shrink-0 -space-x-3">
                {t.products.slice(0, 3).map((p) =>
                  p.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={p.id}
                      src={p.image_url}
                      alt=""
                      loading="lazy"
                      className="size-10 rounded-md border-2 border-sheet bg-paper object-cover"
                    />
                  ) : null,
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-semibold text-ink group-hover:text-cyan">{t.key}</span>
                  {t.new && <span className="rounded-md bg-cyan/10 px-1.5 text-[11px] font-medium leading-[18px] text-cyan">Mới</span>}
                  <IpBadge level={t.ip_level} />
                </span>
                <span className="mt-0.5 block text-xs leading-4 text-ink-2">
                  +{formatInt(Math.round(t.gain_7d))} lượt lưu trong 7 ngày, {t.listings} mẫu của {t.shops} shop
                  {t.growth !== null && t.growth > 0 && <>, tăng {formatGrowth(t.growth)}</>}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ── Shops speeding up ── */

function Shops({ load }: { load: Load<{ items: Shop[] }> }) {
  if (load.error) return <Failed error={load.error} />;
  if (!load.data) return <Loading rows={4} />;
  const items = load.data.items.filter((s) => s.pace !== null && s.pace > 1);
  if (items.length === 0) return <Empty>Tuần này chưa có shop nào bán nhanh lên rõ.</Empty>;
  return (
    <Card padded={false} className="overflow-hidden">
      <ul className="divide-y divide-rule">
        {items.map((s) => (
          <li key={s.id}>
            <Link href={`/shops/${s.id}`} className="group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-paper/50">
              <ShopIcon shop={s} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink group-hover:text-cyan">{s.name}</span>
                <span className="block text-xs leading-4 text-ink-2">
                  {s.sales_7d ? `${formatInt(s.sales_7d.value)} đơn trong 7 ngày` : "—"}
                  {s.listings_7d && s.listings_7d.value > 0 && `, tung ${formatInt(s.listings_7d.value)} mẫu mới`}
                </span>
              </span>
              <Pace pace={s.pace} className="text-sm" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
