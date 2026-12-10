"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { ApiError, api, type CalendarEvent, type CalendarPhase } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import HorizonStrip, { eventAnchor } from "@/components/HorizonStrip";
import { Button, Card, EmptyState, Hint, Notice, PageHeader, Select, StatusBadge, Tabs, phaseDotClass } from "@/components/ui";

type View = "list" | "month" | "quarter";

const VIEWS: { value: View; label: string }[] = [
  { value: "list", label: "Danh sách" },
  { value: "month", label: "Lưới tháng" },
  { value: "quarter", label: "Lộ trình quý" },
];

const TYPE_LABEL: Record<CalendarEvent["type"], string> = {
  holiday: "Lễ",
  occasion: "Dịp",
  awareness: "Tháng nhận thức",
  sale: "Sale TikTok Shop",
};

/** The "Làm ngay" groups: what to work on today, by the phase each event is in. */
const NOW_GROUPS: { title: string; phases: CalendarPhase[]; hint: string }[] = [
  { title: "Thiết kế", phases: ["design"], hint: "nghiên cứu ngách, làm mẫu" },
  { title: "Lên sản phẩm", phases: ["launch"], hint: "đăng mẫu, quay video" },
  { title: "Đẩy mạnh", phases: ["push", "cutoff"], hint: "chạy quảng cáo, nhân mẫu bán tốt" },
  { title: "Cao điểm", phases: ["peak"], hint: "giữ quảng cáo, chuẩn bị dịp kế" },
];

const MONTHS = ["Tháng 1", "Tháng 2", "Tháng 3", "Tháng 4", "Tháng 5", "Tháng 6", "Tháng 7", "Tháng 8", "Tháng 9", "Tháng 10", "Tháng 11", "Tháng 12"];

function shortDm(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

function shortDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export default function CalendarRoute() {
  return (
    <Suspense fallback={null}>
      <CalendarView />
    </Suspense>
  );
}

function CalendarView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const view: View = VIEWS.find((v) => v.value === params.get("view"))?.value ?? "list";
  const [listDays, setListDays] = useState(120);
  // The month grid needs a year; the quarter roadmap needs events whose prep (up to ~90 days) starts in the next 91 days.
  const days = view === "month" ? 365 : view === "quarter" ? 240 : listDays;
  const [tick, setTick] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  /** A card to scroll to once the list shows it (set when an event is picked from another view). */
  const pendingAnchor = useRef<string | null>(null);
  const key = `${days}#${tick}`;
  const result = useApi(key, () => api.getCalendar(days));
  const loading = result.loading;

  const page = result.data;

  // After switching to the list to show one event, scroll to its card once it is rendered.
  useEffect(() => {
    if (!pendingAnchor.current || view !== "list" || loading) return;
    document.getElementById(pendingAnchor.current)?.scrollIntoView({ behavior: "smooth", block: "start" });
    pendingAnchor.current = null;
  }, [view, loading, page]);

  function setView(next: View) {
    const qs = new URLSearchParams(params.toString());
    if (next === "list") qs.delete("view");
    else qs.set("view", next);
    const s = qs.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  }

  function goTo(anchor: string) {
    const card = view === "list" && !loading ? document.getElementById(anchor) : null;
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    pendingAnchor.current = anchor;
    // The list horizon must reach the event (it may be months away, or beyond the chosen range).
    setListDays(365);
    if (view !== "list") setView("list");
  }

  async function follow(keyword: string) {
    try {
      await api.addSeed(keyword);
      setMessage(`Đã thêm "${keyword}" vào watchlist — lần quét tới sẽ lấy dữ liệu cho ngách này.`);
      setTick((t) => t + 1);
    } catch (err) {
      setMessage(err instanceof ApiError && err.status === 409 ? `"${keyword}" đã có trong watchlist.` : String(err));
    }
  }

  return (
    <div>
      <PageHeader
        title="Lịch mùa vụ"
        meta={page && <>Hôm nay ở Mỹ: {shortDate(page.today)}</>}
        description={
          <>
            Mốc tính lùi từ ngày sự kiện: thiết kế −8 tuần, lên sản phẩm −6 tuần, đẩy mạnh −4 tuần, hạn chót đặt hàng −
            {(page?.fulfillment_days ?? 10) + 3} ngày (thời gian in + giao POD + đệm 3 ngày, chỉnh trong backend/config/us_calendar.yaml).
          </>
        }
      />
      {message && <Notice className="mb-4">{message}</Notice>}
      {result.error && !loading && (
        <Notice tone="error" title="Không tải được lịch" className="mb-4">
          <span className="break-all font-mono text-xs">{result.error}</span>
        </Notice>
      )}

      {page && <NowBox events={page.events} onPick={goTo} />}

      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <Tabs<View> label="Cách xem lịch" items={VIEWS} value={view} onChange={setView} className="min-w-0 flex-1" />
        {view === "list" && (
          <label className="flex shrink-0 items-center gap-2 text-xs text-ink-2">
            Khoảng
            <Select aria-label="Khoảng thời gian" value={listDays} onChange={(e) => setListDays(Number(e.target.value))}>
              <option value={60}>60 ngày tới</option>
              <option value={120}>120 ngày tới</option>
              <option value={240}>240 ngày tới</option>
              <option value={365}>12 tháng tới</option>
            </Select>
          </label>
        )}
      </div>

      {loading && (
        <div className="space-y-4" role="status" aria-label="Đang tải">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-lg bg-rule/40" />
          ))}
        </div>
      )}
      {page && !loading && page.events.length === 0 && (
        <EmptyState title="Không có sự kiện nào trong khoảng này" body="Thử chọn khoảng thời gian dài hơn." />
      )}

      {page && !loading && view === "month" && <MonthGrid events={page.events} today={page.today} onPick={goTo} />}
      {page && !loading && view === "quarter" && (
        <HorizonStrip events={page.events} today={page.today} span={91} onPick={goTo} />
      )}
      {page && !loading && view === "list" && (
        <>
          <HorizonStrip events={page.events} today={page.today} />
          <ol className="space-y-4">
            {page.events.map((event) => (
              <EventCard key={`${event.key}-${event.start}`} event={event} today={page.today} onFollow={follow} onPick={goTo} />
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

/** What to work on now: the events in each active phase, and for events at their peak, the one to prepare next. */
function NowBox({ events, onPick }: { events: CalendarEvent[]; onPick: (anchor: string) => void }) {
  const groups = NOW_GROUPS.map((g) => ({ ...g, events: events.filter((e) => g.phases.includes(e.phase)) }));
  if (groups.every((g) => g.events.length === 0)) return null;
  const handoffs = events.filter((e) => e.phase === "peak" && e.next_up);
  return (
    <section aria-labelledby="now-title" className="mb-6 space-y-3">
      <h2 id="now-title" className="text-[18px] font-semibold leading-6 text-ink">
        Làm ngay
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {groups.map((g) => (
          <div
            key={g.title}
            className={`min-w-0 rounded-lg border bg-sheet p-4 shadow-card ${g.events.length > 0 ? "border-rule" : "border-rule/70 text-ink-2"}`}
          >
            <p className="flex items-baseline gap-2">
              <span className={`font-mono text-2xl font-semibold leading-none ${g.events.length > 0 ? "text-ink" : "text-ink-2"}`}>
                {g.events.length}
              </span>
              <span className={`text-sm font-medium ${g.events.length > 0 ? "text-ink" : "text-ink-2"}`}>{g.title}</span>
            </p>
            <p className="mt-0.5 text-xs text-ink-2">{g.hint}</p>
            {g.events.length > 0 && (
              <ul className="mt-2 space-y-1">
                {g.events.map((e) => (
                  <li key={eventAnchor(e)} className="flex items-center gap-1.5 text-sm">
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${phaseDotClass(e.phase)}`} />
                    <button type="button" onClick={() => onPick(eventAnchor(e))} className="min-w-0 truncate text-left text-ink hover:text-cyan hover:underline">
                      {e.name}
                    </button>
                    <span className="shrink-0 font-mono text-xs text-ink-2">{shortDm(e.start)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {handoffs.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-rule bg-sheet px-4 py-3 text-sm text-ink shadow-card">
          {handoffs.map((e) => (
            <li key={eventAnchor(e)}>
              {e.name} đang cao điểm → chuẩn bị tiếp <strong className="font-semibold">{e.next_up!.name}</strong>{" "}
              <span className="text-ink-2">
                ({e.next_up!.phase_label}, còn {e.next_up!.days_until} ngày)
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Twelve months from the current one; each lists the events that start in it. */
function MonthGrid({ events, today, onPick }: { events: CalendarEvent[]; today: string; onPick: (anchor: string) => void }) {
  const [y0, m0] = today.split("-").map(Number);
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = ((m0 - 1 + i) % 12) + 1;
    const y = y0 + Math.floor((m0 - 1 + i) / 12);
    const prefix = `${y}-${String(m).padStart(2, "0")}`;
    return { y, m, events: events.filter((e) => e.start.startsWith(prefix)) };
  });
  return (
    <ol className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
      {months.map((month, i) => (
        <li
          key={`${month.y}-${month.m}`}
          className={`rounded-lg border bg-sheet p-4 shadow-card ${i === 0 ? "border-cyan/50" : "border-rule"}`}
        >
          <h3 className="flex items-baseline justify-between border-b border-rule pb-2">
            <span className="text-base font-semibold text-ink">{MONTHS[month.m - 1]}</span>
            <span className={`text-xs ${i === 0 ? "font-medium text-cyan" : "font-mono text-ink-2"}`}>{i === 0 ? "Tháng này" : month.y}</span>
          </h3>
          {month.events.length === 0 ? (
            <p className="pt-2 text-sm text-ink-2">Không có dịp lớn.</p>
          ) : (
            <ul className="space-y-2 pt-2.5">
              {month.events.map((e) => (
                <li key={eventAnchor(e)} className="flex items-start gap-2 text-sm">
                  <span className="w-11 shrink-0 font-mono text-xs leading-5 text-ink-2">{shortDm(e.start)}</span>
                  <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${phaseDotClass(e.phase)}`} />
                  <span className="min-w-0">
                    <button type="button" onClick={() => onPick(eventAnchor(e))} className="text-left font-medium leading-5 text-ink hover:text-cyan hover:underline">
                      {e.name}
                    </button>
                    <span className="block text-xs text-ink-2">
                      {TYPE_LABEL[e.type]} · {e.phase_label.replace(/^[^\p{L}]+/u, "")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

function EventCard({
  event,
  today,
  onFollow,
  onPick,
}: {
  event: CalendarEvent;
  today: string;
  onFollow: (keyword: string) => void;
  onPick: (anchor: string) => void;
}) {
  const deadline = event.phase === "peak" ? event.order_by : event.ship_by;
  const ongoing = event.end !== event.start && event.start <= today && today <= event.end;
  const milestones = [
    event.design_start >= today && `Thiết kế từ ${shortDate(event.design_start)}`,
    event.launch_by >= today && `lên sản phẩm trước ${shortDate(event.launch_by)}`,
    event.push_from >= today && `đẩy mạnh từ ${shortDate(event.push_from)}`,
    deadline && deadline >= today && `Hạn chót đặt hàng ${shortDate(deadline)}`,
  ].filter(Boolean) as string[];
  const next = event.next_up;
  return (
    <li id={eventAnchor(event)} className="grid scroll-mt-6 gap-2 md:grid-cols-[9.5rem_1fr] md:gap-6">
      <div className="flex items-baseline gap-2 md:block md:pt-4 md:text-right">
        <p className="font-mono text-sm font-medium text-ink">
          {shortDate(event.start)}
          {event.end !== event.start && <span className="text-ink-2"> – {shortDm(event.end)}</span>}
        </p>
        <p className="mt-0.5 text-xs text-ink-2">
          {ongoing
            ? `đang diễn ra · kết thúc ${shortDm(event.end)}`
            : event.days_until > 0
              ? `còn ${event.days_until} ngày`
              : event.phase === "after"
                ? "đã qua"
                : "đang diễn ra"}
        </p>
      </div>
      <Card className={event.phase === "after" ? "opacity-70" : ""}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="text-base font-semibold leading-6 text-ink">{event.name}</h2>
          <span className="rounded bg-paper px-1.5 py-0.5 text-xs text-ink-2">{TYPE_LABEL[event.type]}</span>
          <StatusBadge kind="phase" status={event.phase} label={event.phase_label} className="ml-auto" />
        </div>
        <p className="mt-2 text-sm text-ink">{event.advice}</p>
        {event.note && <p className="mt-1 text-xs text-ink-2">{event.note}</p>}
        {next && (
          <p className="mt-2 text-sm text-ink">
            Tiếp theo:{" "}
            <a
              href={`#${eventAnchor({ key: next.key, start: next.start })}`}
              onClick={(ev) => {
                ev.preventDefault();
                onPick(eventAnchor({ key: next.key, start: next.start }));
              }}
              className="font-semibold text-cyan underline-offset-2 hover:underline"
            >
              chuẩn bị {next.name}
            </a>{" "}
            <span className="text-ink-2">
              ({next.phase_label}, còn {next.days_until} ngày)
            </span>
          </p>
        )}
        {milestones.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-rule pt-3 text-xs text-ink-2">
            {milestones.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}

        {event.seed_ideas.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-medium text-ink-2">Ghép với ngách của bạn</p>
            <div className="flex flex-wrap items-center gap-2">
              {event.seed_ideas.map((idea) => (
                <span
                  key={idea.keyword}
                  className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-paper/50 py-0.5 pl-2 pr-1 text-[13px] text-ink"
                >
                  {idea.keyword_id ? (
                    <Link href={`/trends/${idea.keyword_id}`} className="hover:text-cyan hover:underline">
                      {idea.keyword}
                    </Link>
                  ) : (
                    idea.keyword
                  )}
                  {idea.score !== null && <span className="font-mono text-xs text-ink-2">{Math.round(idea.score)}</span>}
                  {idea.is_seed ? (
                    <span className="pr-2" />
                  ) : (
                    <Button variant="ghost" size="sm" className="h-6 text-cyan" onClick={() => onFollow(idea.keyword)}>
                      + Theo dõi
                    </Button>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}

        {event.radar_matches.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-medium text-ink-2">Đang có trên Trend Radar</p>
            <div className="flex flex-wrap gap-2">
              {event.radar_matches.map((m) => (
                <Link
                  key={m.keyword_id}
                  href={`/trends/${m.keyword_id}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-sheet px-2 py-0.5 text-[13px] text-ink hover:border-cyan/40 hover:text-cyan"
                >
                  {m.keyword} <span className="font-mono text-xs text-ink-2">{Math.round(m.score)}</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {event.topic_matches.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-medium text-ink-2">Ngách mới nổi khớp dịp</p>
            <div className="flex flex-wrap gap-2">
              {event.topic_matches.map((t) => (
                <Link
                  key={t.key}
                  href={`/topics/${encodeURIComponent(t.key)}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-cyan/30 bg-cyan/5 px-2 py-0.5 text-[13px] text-ink hover:border-cyan hover:text-cyan"
                  title={`Hạng ${t.rank} · ${t.listings} mẫu`}
                >
                  {t.key} <span className="font-mono text-xs text-ink-2">{t.score.toFixed(1)}×</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {event.hot_listings > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 inline-flex items-center gap-1 text-xs font-medium text-ink-2">
              Đang bán tốt cùng dịp <Hint term="ket_hop" />
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {event.hot_combos.map((c) => (
                <Link
                  key={c.tag}
                  href={`/tools?tool=research&tag=${encodeURIComponent(c.tag)}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-sheet px-2 py-0.5 text-[13px] text-ink hover:border-cyan/40 hover:text-cyan"
                  title={`${c.listings} mẫu bán tốt của dịp này có tag “${c.tag}” — bấm để nghiên cứu tag`}
                >
                  + {c.tag} <span className="font-mono text-xs text-ink-2">{c.listings}</span>
                </Link>
              ))}
              <Link
                href={`/signals?status=all&occasion=${encodeURIComponent(event.key)}`}
                className="text-sm text-cyan hover:underline"
              >
                Xem mẫu Etsy của dịp
              </Link>
            </div>
          </div>
        )}
      </Card>
    </li>
  );
}
