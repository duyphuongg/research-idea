"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { SalesDelta, ShopIcon } from "@/components/ShopBits";
import { Button, ButtonLink, Card, EmptyState, Notice, Section } from "@/components/ui";
import { api, type Shop } from "@/lib/api";
import { formatInt } from "@/lib/format";

const TH_BASE = "whitespace-nowrap px-3 py-2.5 text-xs font-medium text-ink-2";
const TH = `${TH_BASE} text-right`;
const TD = "whitespace-nowrap px-3 py-2.5 text-right font-mono text-sm tabular-nums text-ink";
// Columns that do not fit on phones; their values move under the shop name there.
const WIDE = "max-md:hidden";

/** Watchlist section: shops the user follows, newest orders first. */
export default function WatchedShops({ className = "" }: { className?: string }) {
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api
        .listShops({ watched: true, sort: "sales_7d", limit: 200 })
        .then((page) => {
          setShops(page.items);
          setError(null);
        })
        .catch((err) => setError(String(err))),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  async function unwatch(shop: Shop) {
    if (!confirm(`Bỏ theo dõi shop “${shop.name}”?`)) return;
    try {
      await api.unwatchShop(shop.id);
      setShops((list) => list?.filter((s) => s.id !== shop.id) ?? null);
    } catch (err) {
      setError(String(err));
    }
  }

  return (
    <Section
      id="watched-shops"
      className={className}
      title={
        <>
          Shop đang theo dõi
          {shops && shops.length > 0 && <span className="ml-2 font-mono text-sm font-normal text-ink-2">{shops.length}</span>}
        </>
      }
      aside={
        <Link href="/shops" className="text-sm font-medium text-cyan hover:underline">
          Mở Shop Explorer →
        </Link>
      }
    >
      {error && (
        <Notice tone="error" title="Không tải được shop">
          <span className="break-all font-mono text-xs">{error}</span>
        </Notice>
      )}
      {!shops && !error && (
        <Card padded={false} className="divide-y divide-rule" aria-label="Đang tải" role="status">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-3 py-3">
              <div className="size-7 shrink-0 animate-pulse rounded-md bg-rule/50" />
              <div className="h-3.5 w-1/3 animate-pulse rounded bg-rule/50" />
              <div className="ml-auto h-3.5 w-16 animate-pulse rounded bg-rule/40" />
            </div>
          ))}
        </Card>
      )}
      {shops && shops.length === 0 && (
        <EmptyState
          title="Chưa theo dõi shop nào"
          body="Bấm ☆ cạnh tên shop ở trang Shop Etsy để theo dõi đơn hàng của shop đó."
          action={
            <ButtonLink size="sm" href="/shops">
              Mở Shop Etsy
            </ButtonLink>
          }
        />
      )}
      {shops && shops.length > 0 && (
        <Card padded={false} className="overflow-hidden">
          <table className="w-full border-collapse text-sm">
            <thead className="border-b border-rule bg-paper/60">
              <tr>
                <th scope="col" className={`${TH_BASE} text-left`}>
                  Shop
                </th>
                <th scope="col" className={TH}>
                  +Đơn 7 ngày
                </th>
                <th scope="col" className={`${TH} ${WIDE}`}>
                  +Đơn 30 ngày
                </th>
                <th scope="col" className={`${TH} ${WIDE}`}>
                  Tổng đơn
                </th>
                <th scope="col" className={`${TH} ${WIDE}`}>
                  +Yêu thích 7 ngày
                </th>
                <th scope="col" className={TH}>
                  <span className="sr-only">Bỏ theo dõi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {shops.map((s) => (
                <tr key={s.id} className="hover:bg-paper/50">
                  <th scope="row" className="px-3 py-2.5 text-left font-normal">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <ShopIcon shop={s} />
                      <span className="min-w-0">
                        <Link
                          href={`/shops/${s.id}`}
                          className="block max-w-[160px] truncate font-semibold text-ink hover:text-cyan hover:underline sm:max-w-[280px]"
                        >
                          {s.name}
                        </Link>
                        <span className="block font-mono text-xs text-ink-2 md:hidden">
                          {formatInt(s.sold_count)} đơn · 30 ngày <SalesDelta delta={s.sales_30d} window={30} />
                        </span>
                      </span>
                    </span>
                  </th>
                  <td className={`${TD} font-semibold`}>
                    <SalesDelta delta={s.sales_7d} window={7} />
                  </td>
                  <td className={`${TD} ${WIDE}`}>
                    <SalesDelta delta={s.sales_30d} window={30} />
                  </td>
                  <td className={`${TD} ${WIDE}`}>{formatInt(s.sold_count)}</td>
                  <td className={`${TD} ${WIDE}`}>
                    <SalesDelta delta={s.favorers_7d} window={7} />
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <Button size="sm" variant="ghost" className="text-ink-2" onClick={() => unwatch(s)} title="Bỏ theo dõi">
                      <span className="max-sm:hidden">Bỏ theo dõi</span>
                      <span className="sm:hidden" aria-hidden="true">
                        ×
                      </span>
                      <span className="sr-only sm:hidden">Bỏ theo dõi</span>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </Section>
  );
}
