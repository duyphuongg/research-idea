import Link from "next/link";
import { TAG_CHIP } from "@/components/SignalCard";
import WorkStatus from "@/components/WorkStatus";
import { Button, ButtonLink, Card, Delta, Meter, ImageZoom, MetricGrid } from "@/components/ui";
import type { WatchItem } from "@/lib/api";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-ink-2">{label}</p>
      {children}
    </div>
  );
}

export default function WatchCard({ item, onRemove }: { item: WatchItem; onRemove: (item: WatchItem) => void }) {
  const { listings, thumbnails, children } = item;
  return (
    <Card padded={false} className="flex min-w-0 flex-col">
      <div className="space-y-2 p-4 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <h2 className="min-w-0 break-words text-base font-semibold leading-snug text-ink">
            {item.keyword_id !== null ? (
              <Link href={`/trends/${item.keyword_id}`} className="hover:text-cyan hover:underline">
                {item.keyword}
              </Link>
            ) : (
              item.keyword
            )}
          </h2>
          <div className="flex items-center gap-2" title="Điểm thị trường 0–100">
            <Meter value={item.score === null ? null : item.score / 100} size="sm" label={undefined} />
            <span className="font-mono text-sm font-semibold text-ink">{item.score === null ? "—" : Math.round(item.score)}</span>
            <Delta value={item.growth} className="text-xs" />
          </div>
        </div>
        {item.keyword_id !== null && <WorkStatus kind="keyword" id={item.keyword_id} title={item.keyword} withNote />}
      </div>

      <MetricGrid
        cells={[
          { label: "Ngách con", value: item.children_total },
          { label: "Mới bứt phá", value: <span className={listings.super_breakout > 0 ? "text-cyan" : "text-ink-2"}>{listings.super_breakout}</span> },
          { label: "Tăng đều", value: <span className={listings.steady_grower > 0 ? "text-go" : "text-ink-2"}>{listings.steady_grower}</span> },
        ]}
      />

      <div className="flex flex-1 flex-col gap-4 border-t border-rule p-4">
        <Row label="Ngách con tìm được">
          {children.length === 0 ? (
            <p className="text-sm text-ink-2">Chưa có — chờ lần quét kế tiếp</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {children.map((c) => (
                <Link key={c.keyword_id} href={`/trends/${c.keyword_id}`} className={`${TAG_CHIP} text-ink hover:border-cyan/40 hover:text-cyan`}>
                  {c.keyword}
                  <span className="ml-1.5 font-mono text-ink-2">{Math.round(c.score)}</span>
                </Link>
              ))}
            </div>
          )}
        </Row>

        {thumbnails.length > 0 && (
          <Row label="Mẫu Etsy đang lên">
            <div className="grid grid-cols-4 gap-2">
              {thumbnails.slice(0, 4).map((t) =>
                t.image_url ? (
                  <ImageZoom
                    key={t.product_id}
                    src={t.image_url}
                    alt={t.title}
                    href={t.url}
                    className="aspect-square overflow-hidden rounded-lg border border-rule bg-paper"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={t.image_url} alt={t.title} className="size-full object-cover" loading="lazy" />
                  </ImageZoom>
                ) : null,
              )}
            </div>
          </Row>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-rule pt-3">
          <ButtonLink size="sm" variant="primary" href={`/niche?keyword=${encodeURIComponent(item.keyword)}`}>
            Phân tích ngách
          </ButtonLink>
          {item.keyword_id !== null && (
            <ButtonLink size="sm" href={`/trends/${item.keyword_id}`}>
              Xem chi tiết
            </ButtonLink>
          )}
          <ButtonLink size="sm" href={`/signals?keyword=${encodeURIComponent(item.keyword)}&status=all`}>
            Xem mẫu
          </ButtonLink>
          <Button size="sm" variant="ghost" className="text-ink-2" onClick={() => onRemove(item)}>
            Bỏ theo dõi
          </Button>
          {item.alerts_7d > 0 && (
            <Link href="/alerts" className="ml-auto text-xs font-medium text-cyan hover:underline">
              {item.alerts_7d} tin trong 7 ngày
            </Link>
          )}
        </div>
      </div>
    </Card>
  );
}
