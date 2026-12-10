import Link from "next/link";
import type { ReactNode } from "react";
import Sparkline from "@/components/Sparkline";
import WorkStatus from "@/components/WorkStatus";
import IpBadge from "@/components/IpBadge";
import { ImageZoom, MetricGrid } from "@/components/ui";
import type { SignalItem, SignalStatus } from "@/lib/api";
import { formatNumber, formatPrice } from "@/lib/format";

export const STATUS_LABEL: Record<SignalStatus, string> = {
  super_breakout: "Mới bứt phá",
  steady_grower: "Tăng đều",
  graduated: "Bán ổn định",
  calibrating: "Đang đo",
  normal: "Bình thường",
  gone: "Đã gỡ",
};

/* ── Shared product-card system (used by SignalCard and ProductCard) ── */

export const CARD_CLASS =
  "group flex min-w-0 flex-col overflow-hidden rounded-lg border border-rule bg-sheet shadow-card transition-shadow hover:shadow-md";

const PILL: Record<SignalStatus, string> = {
  super_breakout: "bg-cyan text-white",
  steady_grower: "bg-go text-white",
  graduated: "bg-ink/80 text-white",
  calibrating: "bg-yellow text-white",
  normal: "bg-ink-2 text-white",
  gone: "bg-ink-2 text-white line-through",
};
const PILL_ICON: Partial<Record<SignalStatus, string>> = { super_breakout: "↗", steady_grower: "↗", graduated: "→" };

/** Solid status pill for image overlays (podtrends-style). */
export function SignalPill({ status }: { status: SignalStatus }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-4 shadow-sm ${PILL[status]}`}>
      {PILL_ICON[status] && <span aria-hidden="true">{PILL_ICON[status]}</span>}
      {STATUS_LABEL[status]}
    </span>
  );
}

/** 4:5 product image on paper (click to zoom), with optional overlays in the corners. */
export function CardImage({
  src,
  alt,
  href,
  topLeft,
  topRight,
}: {
  src: string | null;
  alt: string;
  href?: string;
  topLeft?: ReactNode;
  topRight?: ReactNode;
}) {
  return (
    <div className="relative aspect-[4/5] overflow-hidden bg-paper">
      {src ? (
        <ImageZoom src={src} alt={alt} href={href} className="relative z-10 h-full w-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} className="h-full w-full object-cover" loading="lazy" />
        </ImageZoom>
      ) : (
        <div className="flex h-full items-center justify-center text-xs text-ink-2">Không có ảnh</div>
      )}
      {topLeft && <div className="pointer-events-none absolute left-2 top-2 z-20 flex flex-wrap gap-1">{topLeft}</div>}
      {topRight && <div className="pointer-events-none absolute right-2 top-2 z-20">{topRight}</div>}
    </div>
  );
}

/** One cell of the spec row: eyebrow label, mono value, optional sub line. */
export function SpecCell({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="eyebrow text-[10px] leading-4 text-ink-2">{label}</p>
      <p className="truncate font-mono text-[13px] font-medium leading-5 text-ink">{value}</p>
      {sub && <p className="truncate font-mono text-[11px] leading-4">{sub}</p>}
    </div>
  );
}

/** Per-day change, mono: +n/ngày in go, −n/ngày in stop, — otherwise. */
export function PerDay({ delta, unit = "/ngày" }: { delta: number | null; unit?: string }) {
  if (delta === null) return <span className="text-ink-2">—</span>;
  if (delta === 0) return <span className="text-ink-2">0{unit}</span>;
  const abs = Math.abs(delta);
  const text = abs < 10 ? abs.toFixed(1) : String(Math.round(abs));
  return (
    <span className={delta > 0 ? "text-go" : "text-stop"}>
      {delta > 0 ? "+" : "−"}
      {text}
      {unit}
    </span>
  );
}

/** Copyright warning: magenta outline, ink text for contrast. */
export function LicensedTag() {
  return (
    <span className="inline-flex items-start gap-1.5 rounded-md border border-magenta bg-sheet px-2 py-0.5 text-[11px] font-medium leading-4 text-ink">
      <span aria-hidden="true" className="mt-[5px] size-1.5 shrink-0 rounded-full bg-magenta" />
      Có thể có bản quyền — đừng sao chép
    </span>
  );
}

export const TAG_CHIP =
  "inline-flex max-w-full items-center truncate rounded-full border border-rule bg-sheet px-2 py-0.5 text-[11px] leading-4 text-ink-2";

function formatDsr(dsr: number | null): string {
  return dsr === null ? "—" : `${(dsr * 100).toFixed(1)}%`;
}

/** The saves/day a status is judged on: the 7-day steady rate once known, else the 1-day change. */
export function signalSpeed(item: Pick<SignalItem, "momentum" | "delta_saves">): number | null {
  return item.momentum ?? item.delta_saves;
}

function speedText(v: number): string {
  return v < 10 ? v.toFixed(1) : String(Math.round(v));
}

export default function SignalCard({ item, onShop }: { item: SignalItem; onShop?: (shop: string) => void }) {
  const speed = signalSpeed(item);
  return (
    <article className={CARD_CLASS}>
      <CardImage
        src={item.image_url}
        alt={item.title}
        href={item.url}
        topLeft={
          <span className="flex flex-col items-start gap-1">
            <SignalPill status={item.status} />
            {item.ip_level !== "green" && (
              <span className="inline-flex rounded-full bg-sheet" title={`Có từ: ${item.ip_terms.join(", ")}`}>
                <IpBadge level={item.ip_level} />
              </span>
            )}
          </span>
        }
      />
      <div className="flex flex-1 flex-col gap-1.5 px-3 pb-2 pt-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-mono text-[13px] font-semibold text-ink">{formatPrice(item.price, item.currency)}</span>
          {item.shop_name &&
            (onShop ? (
              <button
                type="button"
                onClick={() => onShop(item.shop_name!)}
                className="min-w-0 truncate text-ink-2 hover:text-cyan hover:underline"
                title={`Chỉ xem mẫu của shop ${item.shop_name}`}
              >
                {item.shop_name}
              </button>
            ) : (
              <span className="min-w-0 truncate text-ink-2">{item.shop_name}</span>
            ))}
        </div>
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="line-clamp-2 min-h-10 text-sm leading-5 text-ink hover:text-cyan"
        >
          {item.title}
        </a>
        <div className="flex items-end justify-between gap-2">
          <p className="font-mono leading-none" title="Lượt lưu mỗi ngày (7 ngày, đã trừ đột biến 1 ngày khi đủ dữ liệu)">
            <span className="text-lg font-semibold tracking-tight text-ink">{speed === null ? "—" : speedText(speed)}</span>
            <span className="ml-1 text-xs text-ink-2">lưu/ngày</span>
          </p>
          <span className="flex shrink-0 items-center gap-2 text-xs text-ink-2">
            {item.spark.length >= 2 && (
              <span title="Lượt lưu 14 ngày gần nhất" className="max-sm:hidden">
                <Sparkline values={item.spark} width={48} height={18} />
              </span>
            )}
            <span title="Số ngày từ lúc đăng">{item.age_days !== null ? `${item.age_days} ngày` : "—"}</span>
          </span>
        </div>
        {(item.spike || (item.heating !== null && item.heating >= 2)) && (
          <div className="flex flex-wrap gap-1">
            {item.heating !== null && item.heating >= 2 && !item.spike && (
              <span
                className="inline-flex w-fit items-center rounded-md bg-go/10 px-1.5 text-[11px] font-medium leading-[18px] text-go"
                title="Lượt lưu mỗi ngày trong 3 ngày gần nhất cao hơn 3 ngày trước đó"
              >
                Đang nóng lên +{speedText(item.heating)}/ngày
              </span>
            )}
            {item.spike && (
              <span
                className="inline-flex w-fit items-center rounded-md bg-yellow/15 px-1.5 text-[11px] font-medium leading-[18px] text-yellow"
                title="Hơn 60% lượt lưu gần đây đến trong 1 ngày — có thể chỉ là đột biến"
              >
                ⚡ Dồn vào 1 ngày
              </span>
            )}
          </div>
        )}
      </div>
      <MetricGrid
        cells={[
          { label: "Lượt lưu", value: formatNumber(item.saves), sub: <PerDay delta={item.delta_saves} unit="" /> },
          { label: "Lượt xem", value: formatNumber(item.views), sub: <PerDay delta={item.delta_views} unit="" /> },
          { label: "Tỉ lệ lưu", value: formatDsr(item.dsr) },
        ]}
      />
      <div className="border-t border-rule px-3 py-2">
        <WorkStatus kind="product" id={item.product_id} title={item.title} />
        {(item.tags.length > 0 || item.shop_sold_count !== null) && (
          <details className="group/details mt-1.5">
            <summary className="cursor-pointer list-none text-xs text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
              <span className="inline-block transition-transform group-open/details:rotate-90" aria-hidden="true">
                ›
              </span>{" "}
              Tag và shop
            </summary>
            {item.shop_sold_count !== null && (
              <p className="mt-1.5 text-xs text-ink-2">
                Shop đã bán <span className="font-mono text-ink">{formatNumber(item.shop_sold_count)}</span> đơn
              </p>
            )}
            {item.tags.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {item.tags.slice(0, 6).map((t) =>
                  t.keyword_id !== null ? (
                    <Link key={t.tag} href={`/trends/${t.keyword_id}`} className={`${TAG_CHIP} text-ink hover:border-cyan/40`}>
                      <span aria-hidden="true" className="mr-1 size-1.5 shrink-0 rounded-full bg-cyan" />
                      {t.tag}
                    </Link>
                  ) : (
                    <span key={t.tag} className={TAG_CHIP}>
                      {t.tag}
                    </span>
                  ),
                )}
              </div>
            )}
          </details>
        )}
      </div>
    </article>
  );
}
