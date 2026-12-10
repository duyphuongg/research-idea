import Sparkline from "@/components/Sparkline";
import WorkStatus from "@/components/WorkStatus";
import { MetricGrid, SourceChip } from "@/components/ui";
import type { Product } from "@/lib/api";
import { PRODUCT_TYPE_LABEL, formatNumber, formatPrice, timeAgo } from "@/lib/format";
import { CARD_CLASS, CardImage, LicensedTag, TAG_CHIP } from "./SignalCard";

const METRIC_UNIT = { reviews: "đánh giá", views: "lượt xem", favorites: "lượt lưu" } as const;

/** Signed 7-day change for the headline: "+12", "−3", "0"; "—" when unknown. */
function signed(n: number | null): string {
  if (n === null) return "—";
  if (n === 0) return "0";
  return `${n > 0 ? "+" : "−"}${formatNumber(Math.round(Math.abs(n)))}`;
}

export default function ProductCard({ product }: { product: Product }) {
  const metric =
    product.velocity_metric ?? (product.reviews !== null ? "reviews" : product.views !== null ? "views" : "favorites");
  const delta = product.delta_7d;

  return (
    <article className={`relative ${CARD_CLASS}`}>
      <CardImage
        src={product.image_url}
        alt={product.title}
        href={product.url}
        topLeft={
          product.hot ? (
            <span
              className="inline-flex items-center gap-1 rounded-md bg-stop px-1.5 py-0.5 text-[11px] font-semibold leading-4 text-white shadow-sm"
              title="Top 10% tăng trưởng trong cùng nguồn và loại áo"
            >
              🔥 Hot
            </span>
          ) : undefined
        }
        topRight={<SourceChip source={product.source} />}
      />
      <div className="flex flex-1 flex-col gap-1.5 px-3 pb-2 pt-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-mono text-[13px] font-semibold text-ink">{formatPrice(product.price, product.currency)}</span>
          <span className="min-w-0 truncate text-ink-2">{product.shop_name ?? "—"}</span>
        </div>
        <a
          href={product.url}
          target="_blank"
          rel="noopener noreferrer"
          className="line-clamp-2 min-h-10 text-sm leading-5 text-ink after:absolute after:inset-0 hover:text-cyan"
        >
          {product.title}
        </a>
        <div className="flex items-end justify-between gap-2">
          <p
            className="min-w-0 truncate font-mono leading-none"
            title={`Mức tăng ${METRIC_UNIT[metric]} trong 7 ngày (ước tính, không phải doanh số)`}
          >
            <span className={`text-lg font-semibold tracking-tight ${delta !== null && delta > 0 ? "text-go" : "text-ink"}`}>
              {signed(delta)}
            </span>
            <span className="ml-1 text-xs text-ink-2">{METRIC_UNIT[metric]}/7 ngày</span>
          </p>
          <span className="flex shrink-0 items-center gap-2 text-xs text-ink-2">
            {product.spark.length >= 2 && (
              <span title={`${METRIC_UNIT[metric]} 14 ngày gần nhất`} className="max-sm:hidden">
                <Sparkline values={product.spark} width={48} height={18} />
              </span>
            )}
          </span>
        </div>
        <p className="flex items-center justify-between gap-2 whitespace-nowrap text-xs text-ink-2">
          <span className="truncate">{PRODUCT_TYPE_LABEL[product.product_type]}</span>
          <span className="truncate" title="Thời gian từ lúc đăng">
            {timeAgo(product.listed_at)}
          </span>
        </p>
      </div>
      <MetricGrid
        cells={[
          { label: "Lượt xem", value: formatNumber(product.views) },
          { label: "Lượt lưu", value: formatNumber(product.favorites) },
          // Etsy rarely exposes reviews per listing: only spend a cell on them when there is a value.
          ...(product.reviews !== null || product.rating !== null
            ? [
                {
                  label: "Đánh giá",
                  value: formatNumber(product.reviews),
                  sub: product.rating !== null ? <span className="text-ink-2">★ {product.rating}</span> : undefined,
                },
              ]
            : []),
        ]}
      />
      <div className="space-y-1.5 border-t border-rule px-3 py-2">
        <WorkStatus kind="product" id={product.id} title={product.title} />
        {product.shop_sold_count !== null && (
          <p className="text-xs text-ink-2">
            Shop đã bán <span className="font-mono text-ink">{formatNumber(product.shop_sold_count)}</span> đơn
          </p>
        )}
        {product.licensed && (
          <div>
            <LicensedTag />
          </div>
        )}
        {product.keywords.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {product.keywords.map((k) => (
              <span key={k} className={TAG_CHIP}>
                {k}
              </span>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
