"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import ProductCard from "@/components/ProductCard";
import { Button, ButtonLink, Card, Delta, EmptyState, Meter, InkDot, Notice, PageHeader, Section, StatTile } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { METRIC_LABEL, formatNumber } from "@/lib/format";
import { type Ink, sourceInk, sourceLabel } from "@/lib/sources";

function pct(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

/** Hex values of the process inks (app/globals.css @theme) — Recharts needs raw colours. */
const INK_HEX: Record<Ink, string> = { cyan: "#2563eb", magenta: "#db2777", yellow: "#d97706", ink: "#1f2328" };
const RULE_HEX = "#e5e7eb";
const INK2_HEX = "#6b7280";
const AXIS_TICK = { fontSize: 10, fill: INK2_HEX, fontFamily: "var(--font-plex-mono), ui-monospace, monospace" };

/** Stat tile value with a thin meter under it (0..1). */
function MeterValue({ text, value }: { text: ReactNode; value: number | null | undefined }) {
  return (
    <span className="flex flex-col gap-2">
      <span>{text}</span>
      {value !== null && value !== undefined && <Meter value={value} size="md" />}
    </span>
  );
}

export default function TrendDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const [tick, setTick] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const key = `${id}#${tick}`;
  const loaded = useApi(key, () =>
    Promise.all([api.getTrend(id), api.listProducts({ keyword_id: id, sort: "velocity", limit: 20 })]),
  );

  async function follow(keyword: string) {
    try {
      await api.addSeed(keyword);
      setMessage("Đã thêm vào watchlist — lần quét tới sẽ lấy sản phẩm Etsy (shop US).");
      setTick((t) => t + 1);
    } catch (err) {
      setMessage(err instanceof ApiError && err.status === 409 ? "Từ khoá đã có trong watchlist." : String(err));
    }
  }

  if (loaded.loading)
    return (
      <div className="space-y-5" role="status" aria-label="Đang tải">
        <div className="h-12 w-64 animate-pulse rounded bg-rule/40" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg bg-rule/40" />
          ))}
        </div>
        <div className="h-48 animate-pulse rounded-lg bg-rule/40" />
      </div>
    );
  if (!loaded.data)
    return (
      <div className="space-y-4">
        <Link href="/trends" className="text-sm text-ink-2 hover:text-ink hover:underline">
          ← Từ khoá đang lên
        </Link>
        <Notice tone="error" title="Không tải được từ khoá">
          {loaded.notFound ? "Không tìm thấy keyword." : loaded.error}
        </Notice>
      </div>
    );
  const [detail, products] = loaded.data;
  const trend = detail.trend;

  return (
    <div className="space-y-8">
      <div>
        <PageHeader
          back={{ href: "/trends", label: "Từ khoá đang lên" }}
          title={detail.keyword}
          description={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{detail.is_seed ? "Trong Watchlist" : "App tự tìm ra"}</span>
              {!detail.is_pod_relevant && (
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <InkDot ink="yellow" size={7} />
                  có thể không phải POD
                </span>
              )}
            </span>
          }
          actions={
            <>
              <ButtonLink size="sm" variant="secondary" href={`/niche?keyword=${encodeURIComponent(detail.keyword)}`}>
                Phân tích ngách
              </ButtonLink>
              {!detail.is_seed && (
                <Button size="sm" variant="primary" onClick={() => follow(detail.keyword)}>
                  + Theo dõi
                </Button>
              )}
            </>
          }
        />
        {message && <Notice tone="info">{message}</Notice>}
      </div>

      <section aria-label="Thông số" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatTile
          label="Điểm"
          value={<MeterValue text={trend ? Math.round(trend.score) : "—"} value={trend ? trend.score / 100 : null} />}
          sub="Thang 0–100"
        />
        <StatTile label="Nhu cầu" value={<MeterValue text={pct(trend?.demand ?? null)} value={trend?.demand} />} />
        <StatTile label="Đà tăng" value={<MeterValue text={pct(trend?.momentum ?? null)} value={trend?.momentum} />} />
        <StatTile
          label="Cạnh tranh (tương đối)"
          value={<MeterValue text={pct(trend?.competition ?? null)} value={trend?.competition} />}
        />
        <StatTile label="Tăng trưởng" value={<Delta value={trend?.growth ?? null} />} sub="So với tuần trước" className="max-sm:col-span-2" />
      </section>

      <Section title="Tín hiệu 30 ngày (thị trường Mỹ)">
        {detail.signals.length === 0 && <EmptyState title="Chưa có tín hiệu" body="Tín hiệu sẽ xuất hiện sau lần quét tới." />}
        <div className="grid gap-4 md:grid-cols-2">
          {detail.signals.map((series) => {
            const ink = sourceInk(series.source);
            return (
              <Card key={`${series.source}/${series.metric}`}>
                <p className="mb-3 flex items-center gap-2 text-sm">
                  <InkDot ink={ink} size={8} />
                  <span className="font-semibold text-ink">{sourceLabel(series.source)}</span>
                  <span className="text-ink-2">· {METRIC_LABEL[series.metric] ?? series.metric}</span>
                </p>
                {series.points.length < 2 ? (
                  <p className="flex items-baseline gap-2">
                    <span className="font-mono text-2xl text-ink">{formatNumber(series.points[0]?.value ?? null)}</span>
                    <span className="text-xs text-ink-2">(cần ≥ 2 ngày để vẽ biểu đồ)</span>
                  </p>
                ) : (
                  <div className="h-40">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={series.points} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                        <CartesianGrid stroke={RULE_HEX} strokeDasharray="2 4" vertical={false} />
                        <XAxis dataKey="date" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: RULE_HEX }} />
                        <YAxis tick={AXIS_TICK} width={48} tickLine={false} axisLine={false} />
                        <Tooltip
                          contentStyle={{ border: `1px solid ${RULE_HEX}`, borderRadius: 6, fontSize: 12 }}
                          labelStyle={{ color: INK2_HEX }}
                          formatter={(v) => [formatNumber(Number(v)), METRIC_LABEL[series.metric] ?? series.metric]}
                        />
                        <Line type="monotone" dataKey="value" stroke={INK_HEX[ink]} dot={false} strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </Section>

      <Section title="Từ khoá liên quan">
        {detail.related.length === 0 && <p className="text-sm text-ink-2">—</p>}
        <div className="flex flex-wrap gap-2">
          {detail.related.map((r) => (
            <Link
              key={`${r.relation}-${r.keyword_id}-${r.source}`}
              href={`/trends/${r.keyword_id}`}
              title={sourceLabel(r.source)}
              className="inline-flex items-center gap-2 rounded-md border border-rule bg-sheet px-2.5 py-1 text-sm text-ink transition-colors hover:border-cyan/40 hover:text-cyan"
            >
              <InkDot ink={sourceInk(r.source)} size={7} />
              {r.relation === "parent" ? "↑ " : ""}
              {r.keyword}
              <span className="font-mono text-xs text-ink-2">{r.score !== null ? Math.round(r.score) : "—"}</span>
            </Link>
          ))}
        </div>
      </Section>

      <Section title="Sản phẩm Etsy (shop US)">
        {!detail.is_seed && (products?.items.length ?? 0) === 0 && (
          <EmptyState
            title="Chưa có sản phẩm"
            body="Theo dõi từ khoá này để lấy sản phẩm Etsy từ lần quét tới."
            action={
              <Button variant="primary" onClick={() => follow(detail.keyword)}>
                + Theo dõi
              </Button>
            }
          />
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          {products?.items.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      </Section>
    </div>
  );
}
