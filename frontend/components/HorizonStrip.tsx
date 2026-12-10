import type { CalendarEvent } from "@/lib/api";

const DAY_MS = 86_400_000;
const LABEL_W = 168; // px reserved on the left for event names

function toDay(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

function dm(day: number): string {
  const d = new Date(day * DAY_MS);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function eventAnchor(e: Pick<CalendarEvent, "key" | "start">): string {
  return `event-${e.key}-${e.start}`;
}

/**
 * The next `span` days as one strip: per event, the prep window (design start → event) as a light bar, the event
 * itself in solid accent, a ▲ at "lên sản phẩm trước" and a red tick at the order-by deadline. Click a row → its card below.
 */
export default function HorizonStrip({
  events,
  today,
  span = 60,
  onPick,
}: {
  events: CalendarEvent[];
  today: string;
  span?: number;
  /** Called instead of following the #anchor link (when the cards are not on screen). */
  onPick?: (anchor: string) => void;
}) {
  const t0 = toDay(today);
  const t1 = t0 + span;
  const rows = events.filter((e) => toDay(e.design_start) <= t1 && toDay(e.end) >= t0 && e.phase !== "after");
  if (rows.length === 0) return null;

  const pct = (day: number) => `${((Math.min(Math.max(day, t0), t1) - t0) / span) * 100}%`;
  const weeks = Array.from({ length: Math.floor(span / 7) + 1 }, (_, i) => t0 + i * 7);

  return (
    <section aria-label={`${span} ngày tới`} className="mb-8 rounded-lg border border-rule bg-sheet p-4 shadow-card">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{span === 91 ? "Quý tới (91 ngày)" : `${span} ngày tới`}</h2>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-5 rounded-full bg-cyan/20" aria-hidden="true" /> chuẩn bị (thiết kế → sự kiện)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-5 rounded-full bg-cyan" aria-hidden="true" /> sự kiện
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-ink" aria-hidden="true">▲</span> lên sản phẩm trước
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-0.5 rounded-full bg-stop" aria-hidden="true" /> hạn chót đặt hàng
          </span>
        </p>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="relative mb-1 h-4 font-mono text-[11px] text-ink-2" style={{ marginLeft: LABEL_W }}>
            {weeks.map((w, i) => (
              <span key={w} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: pct(w) }}>
                {i === 0 ? "hôm nay" : dm(w)}
              </span>
            ))}
          </div>
          <ol className="space-y-1">
            {rows.map((e) => {
              const deadline = e.phase === "peak" ? e.order_by : e.ship_by; // same rule as the event cards
              const prepFrom = toDay(e.design_start);
              const start = toDay(e.start);
              const end = toDay(e.end) + 1;
              return (
                <li key={eventAnchor(e)}>
                  <a
                    href={`#${eventAnchor(e)}`}
                    onClick={
                      onPick &&
                      ((ev) => {
                        ev.preventDefault();
                        onPick(eventAnchor(e));
                      })
                    }
                    className="group flex items-center rounded-md py-0.5 hover:bg-paper"
                    title={`${e.name}: ${e.phase_label}`}
                  >
                    <span
                      className="truncate pr-3 text-right text-xs text-ink group-hover:text-cyan"
                      style={{ width: LABEL_W, flex: "none" }}
                    >
                      {e.name}
                    </span>
                    <span className="relative h-5 flex-1">
                      {weeks.map((w) => (
                        <span key={w} className="absolute inset-y-0 w-px bg-rule" style={{ left: pct(w) }} aria-hidden="true" />
                      ))}
                      {prepFrom < start && (
                        <span
                          className="absolute top-1.5 h-2 rounded-full bg-cyan/20"
                          style={{ left: pct(prepFrom), width: `calc(${pct(start)} - ${pct(prepFrom)})` }}
                        />
                      )}
                      {start <= t1 && (
                        <span
                          className="absolute top-1 h-3 min-w-1 rounded-full bg-cyan"
                          style={{ left: pct(start), width: `calc(${pct(end)} - ${pct(start)})` }}
                        />
                      )}
                      {toDay(e.launch_by) >= t0 && toDay(e.launch_by) <= t1 && (
                        <span
                          className="absolute -translate-x-1/2 text-[10px] leading-5 text-ink"
                          style={{ left: pct(toDay(e.launch_by)) }}
                          aria-hidden="true"
                        >
                          ▲
                        </span>
                      )}
                      {deadline && toDay(deadline) >= t0 && toDay(deadline) <= t1 && (
                        <span
                          className="absolute inset-y-0.5 w-0.5 bg-stop"
                          style={{ left: pct(toDay(deadline)) }}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  </a>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
