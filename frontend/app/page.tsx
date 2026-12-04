"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import IpBadge from "@/components/IpBadge";
import { signalSpeed } from "@/components/SignalCard";
import { Pace } from "@/components/ShopBits";
import WorkMenu, { WorkChip } from "@/components/WorkMenu";
import SourceHealthBanner from "@/components/SourceHealthBanner";
import { Hint, Notice, PageHeader, Section, StatusBadge } from "@/components/ui";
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
        title="Hôm nay"
        description="Những việc đáng làm nhất sau lần quét mới nhất. Bấm vào từng mục để xem đầy đủ."
        meta={calendar.data && <>Ngày {formatDay(calendar.data.today)}</>}
      />
      <SourceHealthBanner />

      <Deadline event={event} />
      <Inbox unread={unread.data?.unread} work={work.data} competitors={competitors.data} />

      <div className="mt-8 space-y-10">
        <Section
          id="today-signals"
          title={
            <span className="inline-flex items-center gap-1.5">
              Mẫu áo Etsy đang được lưu nhanh <Hint term="luu" />
            </span>
          }
          aside={<SeeAll href="/signals">Xem tất cả mẫu</SeeAll>}
        >
          <Signals load={signals} />
        </Section>

        <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Section
            id="today-trends"
            title="Từ khoá nên làm mẫu"
            aside={<SeeAll href="/trends">Xem tất cả từ khoá</SeeAll>}
          >
            <Trends load={trends} />
          </Section>
          <div className="space-y-10">
            <Section id="today-topics" title="Ngách mới nổi" aside={<SeeAll href="/topics">Xem tất cả</SeeAll>}>
              <Topics load={topics} />
            </Section>
            <Section
              id="today-shops"
              title={
                <span className="inline-flex items-center gap-1.5">
                  Shop Etsy đang bán nhanh lên <Hint term="nhip" />
                </span>
              }
              aside={<SeeAll href="/shops">Xem tất cả shop</SeeAll>}
            >
              <Shops load={shops} />
            </Section>
          </div>
        </div>
      </div>
    </div>
  );
}

function SeeAll({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-sm text-ink-2 underline-offset-2 hover:text-ink hover:underline">
      {children}
    </Link>
  );
}

function Failed({ error }: { error: string }) {
  return <Notice tone="error">Không tải được: {error}</Notice>;
}

function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-md bg-rule/50" />
      ))}
    </div>
  );
}

/* ── Hero: the season deadline a POD seller works against ── */

function Deadline({ event }: { event: CalendarEvent | null }) {
  if (!event) return null;
  const live = event.days_until <= 0;
  return (
    <Link
      href="/calendar"
      className="group grid gap-x-8 gap-y-3 rounded-md border border-ink bg-sheet p-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:p-6"
    >
      <div className="flex items-baseline gap-2 sm:flex-col sm:items-start sm:gap-0">
        {live ? (
          <span className="font-display font-wide text-[32px] font-extrabold leading-none text-ink">Đang diễn ra</span>
        ) : (
          <>
            <span className="font-display font-wider text-[64px] font-extrabold leading-[0.9] tracking-tight text-ink sm:text-[88px]">
              {event.days_until}
            </span>
            <span className="text-sm text-ink-2">ngày nữa</span>
          </>
        )}
      </div>
      <div className="min-w-0 self-center">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display font-wide text-[22px] font-extrabold leading-tight text-ink sm:text-[26px]">
            {event.name}
          </h2>
          <StatusBadge kind="phase" status={event.phase} />
        </div>
        <p className="mt-2 max-w-[68ch] text-[15px] leading-6 text-ink">{event.advice}</p>
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <DeadlineDate label="Đăng mẫu trước" iso={event.launch_by} />
          <DeadlineDate label="Chạy quảng cáo từ" iso={event.push_from} />
          {event.ship_by && <DeadlineDate label="Gửi hàng trước" iso={event.ship_by} />}
        </dl>
        <span className="mt-3 inline-block text-sm text-ink-2 group-hover:text-ink group-hover:underline">
          Xem lịch mùa vụ
        </span>
      </div>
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

/* ── What is waiting for the user ── */

function Inbox({
  unread,
  work,
  competitors,
}: {
  unread?: number;
  work?: WorkItem[];
  competitors?: Competitor[];
}) {
  const designing = work?.filter((w) => w.status === "designing").length;
  const ideas = work?.filter((w) => w.status === "idea").length;
  const shopifyNew = competitors?.reduce((sum, c) => sum + c.new_count, 0);
  const items: { href: string; text: string; strong: boolean }[] = [];
  if (unread !== undefined)
    items.push({ href: "/alerts", text: unread ? `${unread} tin mới chưa đọc` : "Không có tin mới", strong: unread > 0 });
  if (designing !== undefined && ideas !== undefined)
    items.push({
      href: "/work",
      text: designing || ideas ? `${designing} mẫu đang thiết kế, ${ideas} ý tưởng chờ làm` : "Chưa có việc nào",
      strong: designing > 0,
    });
  if (competitors && competitors.length > 0 && shopifyNew !== undefined)
    items.push({
      href: "/competitors",
      text: shopifyNew ? `${shopifyNew} mẫu mới ở shop Shopify đối thủ` : "Đối thủ Shopify chưa ra mẫu mới",
      strong: shopifyNew > 0,
    });
  if (items.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2 text-sm">
      {items.map((i) => (
        <li key={i.href}>
          <Link
            href={i.href}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 hover:border-ink ${
              i.strong ? "border-ink-2 bg-sheet font-medium text-ink" : "border-rule text-ink-2"
            }`}
          >
            {i.strong && <span aria-hidden="true" className="size-1.5 rounded-full bg-magenta" />}
            {i.text}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ── Fast-saved Etsy listings ── */

function Signals({ load }: { load: Load<SignalItem[]> }) {
  if (load.error) return <Failed error={load.error} />;
  if (!load.data) return <Loading rows={2} />;
  if (load.data.length === 0)
    return (
      <p className="text-sm text-ink-2">
        Chưa có mẫu nào đang lên rõ. Mẫu mới phát hiện cần 1–2 lần quét để đo tốc độ.{" "}
        <Link href="/signals?status=calibrating" className="underline">
          Xem mẫu đang đo
        </Link>
      </p>
    );
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
      {load.data.map((s, i) => (
        <li key={s.product_id} className={`min-w-0 ${i >= 4 ? "hidden sm:block" : ""}`}>
          <a
            href={s.url}
            target="_blank"
            rel="noreferrer"
            className="group block overflow-hidden rounded-md border border-rule bg-sheet hover:border-ink-2"
          >
            <div className="aspect-[4/5] overflow-hidden bg-paper">
              {s.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
              )}
            </div>
            <div className="space-y-1 p-2">
              <p className="font-mono text-[15px] font-semibold leading-5 text-ink">
                +{formatNumber(signalSpeed(s))}
                <span className="ml-1 text-xs font-normal text-ink-2">lưu/ngày</span>
              </p>
              <p className="line-clamp-2 text-xs leading-4 text-ink" title={s.title}>
                {s.title}
              </p>
              <p className="text-[11px] leading-4 text-ink-2">
                {s.age_days !== null ? `Đăng ${s.age_days} ngày` : "—"} · {formatPrice(s.price, s.currency)}
              </p>
              <span className="flex flex-wrap gap-1">
                <StatusBadge kind="signal" status={s.status} />
                <IpBadge level={s.ip_level} />
              </span>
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
  if (load.data.items.length === 0) return <p className="text-sm text-ink-2">Chưa có dữ liệu từ khoá.</p>;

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
      <ol className="divide-y divide-rule rounded-md border border-rule bg-sheet">
        {load.data.items.map((t) => (
          <li key={t.keyword_id} className="flex items-start gap-3 px-4 py-3">
            <span className="mt-0.5 w-10 shrink-0 text-right font-mono text-lg font-semibold leading-6 text-ink">
              {t.opportunity !== null && t.opportunity !== undefined ? Math.round(t.opportunity) : Math.round(t.score)}
            </span>
            <div className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <Link href={`/trends/${t.keyword_id}`} className="font-semibold text-ink hover:underline">
                  {t.keyword}
                </Link>
                <IpBadge level={t.ip?.level} hits={t.ip?.hits} />
                <WorkChip kind="keyword" id={t.keyword_id} />
              </span>
              <p className="text-sm leading-5 text-ink-2">{trendReason(t)}</p>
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
  if (items.length === 0) return <p className="text-sm text-ink-2">Chưa có ngách nào nổi lên.</p>;
  return (
    <ul className="space-y-3">
      {items.map((t) => (
        <li key={t.key}>
          <Link
            href={`/topics/${encodeURIComponent(t.key)}`}
            className="flex items-center gap-3 rounded-md border border-rule bg-sheet p-2 hover:border-ink-2"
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
                    className="size-11 rounded border-2 border-sheet object-cover"
                  />
                ) : null,
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate font-semibold text-ink">{t.key}</span>
                {t.new && <span className="rounded bg-yellow/20 px-1.5 text-[11px] font-medium text-ink">Mới</span>}
                <IpBadge level={t.ip_level} />
              </span>
              <span className="block text-xs leading-4 text-ink-2">
                +{formatInt(Math.round(t.gain_7d))} lượt lưu trong 7 ngày, {t.listings} mẫu của {t.shops} shop
                {t.growth !== null && t.growth > 0 && <>, tăng {formatGrowth(t.growth)}</>}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ── Shops speeding up ── */

function Shops({ load }: { load: Load<{ items: Shop[] }> }) {
  if (load.error) return <Failed error={load.error} />;
  if (!load.data) return <Loading rows={4} />;
  const items = load.data.items.filter((s) => s.pace !== null && s.pace > 1);
  if (items.length === 0) return <p className="text-sm text-ink-2">Tuần này chưa có shop nào bán nhanh lên rõ.</p>;
  return (
    <ul className="divide-y divide-rule rounded-md border border-rule bg-sheet">
      {items.map((s) => (
        <li key={s.id}>
          <Link href={`/shops/${s.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-paper">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-ink">{s.name}</span>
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
  );
}
