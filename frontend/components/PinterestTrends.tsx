"use client";

import Link from "next/link";
import { useState } from "react";
import IpBadge from "@/components/IpBadge";
import { ButtonLink, Card, Checkbox, EmptyState, Hint, Notice, Select } from "@/components/ui";
import { api, type PinterestQuery, type PinterestStage } from "@/lib/api";
import { formatDay, formatRatio } from "@/lib/format";
import { ipLevelsFor } from "@/lib/ip";
import { useApi } from "@/lib/useApi";

const TH = "eyebrow whitespace-nowrap px-4 py-2.5 text-left text-ink-2 max-md:px-2";
const TD = "px-4 py-3 align-middle max-md:px-2";
const WIDE = "max-md:hidden";

const STAGE: Record<PinterestStage, { label: string; cls: string }> = {
  emerging: { label: "Mới nổi", cls: "bg-yellow/20 border-yellow/60" },
  rising: { label: "Đang tăng", cls: "bg-go/10 border-go/40" },
  peak: { label: "Đỉnh", cls: "bg-paper border-rule" },
  cooling: { label: "Giảm", cls: "bg-stop/10 border-stop/40" },
  stable: { label: "Ổn định", cls: "bg-paper border-rule" },
};

const researchHref = (keyword: string) => `/tools?tool=research&tag=${encodeURIComponent(keyword)}`;

function ratioClass(ratio: number | null): string {
  if (ratio === null) return "text-ink-2";
  return ratio > 0 ? "text-go" : ratio < 0 ? "text-stop" : "text-ink-2";
}

/** Pinterest growth of our apparel keywords (lookups + Pinterest's rising lists), with their stage. */
export default function PinterestTrends() {
  const [query, setQuery] = useState<PinterestQuery>({ fit_only: true, sort: "mom" });
  const result = useApi(JSON.stringify(query), async () => {
    const page = await api.listPinterest(query);
    return { page, ip: await ipLevelsFor(page.items.map((i) => i.keyword)).catch(() => undefined) };
  });
  const page = result.data?.page;
  const items = page?.items ?? [];
  const filtered = query.stage !== undefined || query.fit_only === false;

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <p className="text-sm text-ink-2">
          <span className="inline-flex items-center gap-1">
            Pinterest Mỹ <Hint term="pinterest_nguon" />
          </span>
          {page?.week_end && <>, tuần kết thúc {formatDay(page.week_end)}</>}
          {page?.date && <> (lấy ngày {formatDay(page.date)})</>}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Select
            aria-label="Giai đoạn"
            value={query.stage ?? ""}
            onChange={(e) =>
              setQuery((q) => ({ ...q, stage: (e.target.value || undefined) as PinterestStage | undefined }))
            }
          >
            <option value="">Mọi giai đoạn</option>
            {(Object.keys(STAGE) as PinterestStage[]).map((s) => (
              <option key={s} value={s}>
                {STAGE[s].label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Xếp theo"
            value={query.sort ?? "mom"}
            onChange={(e) => setQuery((q) => ({ ...q, sort: e.target.value as "mom" | "yoy" }))}
          >
            <option value="mom">Tăng theo tháng</option>
            <option value="yoy">Tăng theo năm</option>
          </Select>
          <span className="inline-flex items-center gap-1.5">
            <Checkbox
              label="Chỉ hợp làm áo"
              checked={query.fit_only ?? true}
              onChange={(e) => setQuery((q) => ({ ...q, fit_only: e.target.checked }))}
            />
            <Hint term="chi_pod" />
          </span>
        </div>
      </div>

      {result.error && !result.loading && (
        <Notice tone="error" title="Không tải được dữ liệu Pinterest" className="mb-4">
          <span className="font-mono text-xs">{result.error}</span>
        </Notice>
      )}
      {result.loading && (
        <Card className="mb-4 text-sm text-ink-2" role="status">
          Đang tải…
        </Card>
      )}
      {!result.loading && page && items.length === 0 && (
        page.date === null ? (
          <EmptyState
            title="Chưa có dữ liệu Pinterest"
            body="Lần quét tới (8h hoặc 20h) sẽ tra từ khoá trên Pinterest. Nếu sau đó vẫn trống, xem trạng thái nguồn “Pinterest xu hướng” và “Pinterest tra từ khoá” ở Cài đặt."
            action={
              <ButtonLink href="/settings" variant="primary">
                Mở Cài đặt
              </ButtonLink>
            }
          />
        ) : (
          <EmptyState
            title={filtered ? "Không có từ khoá khớp bộ lọc" : "Chưa có từ khoá áo nào có số trên Pinterest"}
            body={filtered ? "Bỏ bớt bộ lọc để xem thêm." : "Bỏ chọn “Chỉ hợp làm áo” để xem cả từ khoá Pinterest không phải áo."}
          />
        )
      )}

      {items.length > 0 && (
        <Card padded={false} className="relative overflow-x-auto">
          <table className="w-full text-sm md:min-w-[640px]">
            <thead>
              <tr className="border-b border-rule">
                <th className={TH}>Từ khoá</th>
                <th className={`${TH} text-right`}>Tháng</th>
                <th className={`${TH} ${WIDE} text-right`}>Năm</th>
                <th className={TH}>
                  <span className="inline-flex items-center gap-1">
                    Giai đoạn <Hint term="giai_doan_pinterest" />
                  </span>
                </th>
                <th className={`${TH} ${WIDE}`}>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.keyword_id} className="border-b border-rule last:border-0 hover:bg-paper/60">
                  <td className={TD}>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={researchHref(item.keyword)}
                        className="font-semibold text-ink underline-offset-2 hover:underline"
                      >
                        {item.keyword}
                      </Link>
                      <IpBadge level={result.data?.ip?.get(item.keyword)} />
                      {!item.is_pod_relevant && (
                        <span className="rounded border border-rule px-1.5 text-[11px] leading-4 text-ink-2">
                          Không phải áo
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-2 md:hidden">
                      Năm: {formatRatio(item.yoy)}
                    </span>
                  </td>
                  <td className={`${TD} text-right font-mono text-xs whitespace-nowrap ${ratioClass(item.mom)}`}>
                    {formatRatio(item.mom)}
                  </td>
                  <td className={`${TD} ${WIDE} text-right font-mono text-xs whitespace-nowrap ${ratioClass(item.yoy)}`}>
                    {formatRatio(item.yoy)}
                  </td>
                  <td className={TD}>
                    {item.stage ? (
                      <span
                        className={`whitespace-nowrap rounded border px-1.5 py-0.5 text-xs text-ink ${STAGE[item.stage].cls}`}
                      >
                        {STAGE[item.stage].label}
                      </span>
                    ) : (
                      <span className="font-mono text-xs text-ink-2">—</span>
                    )}
                  </td>
                  <td className={`${TD} ${WIDE} text-right`}>
                    <ButtonLink href={researchHref(item.keyword)} size="sm">
                      Nghiên cứu
                    </ButtonLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
