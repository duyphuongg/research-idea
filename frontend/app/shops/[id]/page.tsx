"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import ProductCard from "@/components/ProductCard";
import { Pace, SalesDelta, ShopIcon, WatchToggle, formatRating, formatSpl, formatUsdShort } from "@/components/ShopBits";
import { Card, EmptyState, Notice, PageHeader, Section, StatTile } from "@/components/ui";
import { api, type ShopDetail } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { formatDay, formatInt } from "@/lib/format";

/** Hex values of the design tokens (app/globals.css @theme) — Recharts needs raw colours. */
const ACCENT_HEX = "#2563eb";
const RULE_HEX = "#e5e7eb";
const INK2_HEX = "#6b7280";
const AXIS_TICK = { fontSize: 11, fill: INK2_HEX };

export default function ShopDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const loaded = useApi(String(id), () => api.getShop(id));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function toggleWatch(detail: ShopDetail) {
    setBusy(true);
    setMessage(null);
    try {
      const updated = detail.watched ? await api.unwatchShop(detail.id) : await api.watchShop(detail.id);
      loaded.mutate((d) => ({ ...d, ...updated }));
    } catch (err) {
      setMessage(String(err));
    } finally {
      setBusy(false);
    }
  }

  if (loaded.loading)
    return (
      <div className="space-y-5" role="status" aria-label="Đang tải">
        <div className="h-12 w-72 max-w-full animate-pulse rounded-lg bg-rule/40" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="h-[88px] animate-pulse rounded-lg bg-rule/40" />
          ))}
        </div>
        <div className="h-56 animate-pulse rounded-lg bg-rule/40" />
      </div>
    );
  if (!loaded.data)
    return (
      <div className="space-y-4">
        <PageHeader back={{ href: "/shops", label: "Shop Etsy" }} title="Shop Etsy" />
        <Notice tone="error" title="Không tải được shop">
          {loaded.notFound ? "Không tìm thấy shop." : loaded.error}
        </Notice>
      </div>
    );
  const shop = loaded.data;
  const points = shop.series.filter((p) => p.sold_count !== null);

  return (
    <div className="space-y-8">
      <div>
        <PageHeader
          back={{ href: "/shops", label: "Shop Etsy" }}
          meta={<>Thấy lần cuối {formatDay(shop.last_seen)}</>}
          title={
            <span className="flex min-w-0 items-center gap-3">
              <ShopIcon shop={shop} size={44} />
              <span className="min-w-0 break-words">{shop.name}</span>
            </span>
          }
          description={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Mở năm <span className="font-mono text-ink">{shop.opened_year ?? "—"}</span>
              </span>
              <span>
                <span className="font-mono text-ink">{formatInt(shop.listing_count)}</span> listing
              </span>
              <span className="font-mono text-ink">{formatRating(shop.review_average, shop.review_count)}</span>
              {shop.url && (
                <>
                      <a href={shop.url} target="_blank" rel="noopener noreferrer" className="font-medium text-cyan hover:underline">
                    Mở trên Etsy ↗
                  </a>
                </>
              )}
            </span>
          }
          actions={<WatchToggle shop={shop} busy={busy} onToggle={() => toggleWatch(shop)} withLabel />}
        />
        {message && (
          <Notice tone="error">
            <span className="break-all font-mono text-xs">{message}</span>
          </Notice>
        )}
      </div>

      <section aria-label="Thông số" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Tổng đơn" value={formatInt(shop.sold_count)} />
        <StatTile label="Đơn thêm 7 ngày" value={<SalesDelta delta={shop.sales_7d} window={7} />} />
        <StatTile label="≈ Doanh thu 7 ngày" value={formatUsdShort(shop.revenue_7d)} sub="Ước tính: đơn × giá trung vị" />
        <StatTile label="Đơn thêm 30 ngày" value={<SalesDelta delta={shop.sales_30d} window={30} />} />
        <StatTile label="Đơn/mẫu" value={formatSpl(shop.sales_per_listing)} />
        <StatTile label="Nhịp so tuần trước" value={<Pace pace={shop.pace} />} />
        <StatTile label="Yêu thích thêm 7 ngày" value={<SalesDelta delta={shop.favorers_7d} window={7} />} />
        <StatTile label="Mẫu thêm 7 ngày" value={<SalesDelta delta={shop.listings_7d} window={7} />} />
      </section>

      <Section title="Tổng đơn theo ngày">
        <Card>
          {points.length < 2 ? (
            <p className="flex flex-wrap items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold text-ink">{formatInt(points[0]?.sold_count ?? shop.sold_count)}</span>
              <span className="text-xs text-ink-2">(cần ≥ 2 ngày để vẽ biểu đồ)</span>
            </p>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={points} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={RULE_HEX} strokeDasharray="2 4" vertical={false} />
                  <XAxis dataKey="date" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: RULE_HEX }} />
                  <YAxis
                    tick={AXIS_TICK}
                    width={56}
                    tickLine={false}
                    axisLine={false}
                    domain={["dataMin", "dataMax"]}
                    tickFormatter={(v) => formatInt(Number(v))}
                  />
                  <Tooltip
                    contentStyle={{ border: `1px solid ${RULE_HEX}`, borderRadius: 8, fontSize: 12 }}
                    labelStyle={{ color: INK2_HEX }}
                    formatter={(v) => [formatInt(Number(v)), "Tổng đơn"]}
                  />
                  <Line type="linear" dataKey="sold_count" stroke={ACCENT_HEX} dot={false} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </Section>

      <Section
        title="Sản phẩm của shop app đã thấy"
        aside={shop.products.length > 0 && <>{formatInt(shop.products.length)} mẫu</>}
      >
        {shop.products.length === 0 ? (
          <EmptyState title="Chưa có sản phẩm" body="App chưa lưu mẫu nào của shop này." />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {shop.products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
