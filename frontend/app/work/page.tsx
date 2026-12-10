"use client";

import Link from "next/link";
import { useEffect } from "react";
import WorkStatus from "@/components/WorkStatus";
import { Button, ButtonLink, Card, EmptyState, ImageZoom, Notice, PageHeader, StatTile } from "@/components/ui";
import type { WorkItem } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { WORK_STATUS, WORK_STATUSES, loadWork, useWork } from "@/lib/work";

export default function WorkPage() {
  const { loaded, error, items } = useWork();
  // Titles/links of items marked elsewhere this session come from the server; refresh on open.
  useEffect(() => {
    loadWork(true);
  }, []);
  const all = [...items.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const groups = WORK_STATUSES.map((status) => ({ status, items: all.filter((i) => i.status === status) })).filter(
    (g) => g.items.length > 0,
  );

  return (
    <div>
      <PageHeader
        title="Việc của tôi"
        description="Ngách và mẫu bạn đã đánh dấu. Ngách/mẫu “Đã đăng” hoặc “Bỏ qua” sẽ không còn báo trong Tin mới."
      />

      {loaded && all.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {WORK_STATUSES.map((status) => {
            const n = all.filter((i) => i.status === status).length;
            return (
              <StatTile
                key={status}
                href={n > 0 ? `#work-${status}` : undefined}
                label={
                  <>
                    <span aria-hidden="true">{WORK_STATUS[status].icon}</span> {WORK_STATUS[status].label}
                  </>
                }
                value={n}
              />
            );
          })}
        </div>
      )}

      {error && (
        <Notice
          tone="error"
          title="Không tải được dữ liệu"
          className="mb-4"
          action={
            <Button size="sm" onClick={() => loadWork(true)}>
              Thử lại
            </Button>
          }
        >
          <span className="break-all font-mono text-xs">{error}</span>
        </Notice>
      )}
      {!loaded && (
        <Card padded={false} className="divide-y divide-rule" aria-label="Đang tải" role="status">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex items-start gap-3 p-3">
              <div className="size-12 shrink-0 animate-pulse rounded-lg bg-rule/50" />
              <div className="flex-1 space-y-2 pt-1">
                <div className="h-3 w-24 animate-pulse rounded bg-rule/40" />
                <div className="h-3.5 w-3/5 animate-pulse rounded bg-rule/50" />
              </div>
            </div>
          ))}
        </Card>
      )}
      {loaded && !error && all.length === 0 && (
        <EmptyState
          title="Chưa có việc nào"
          body="Chọn trạng thái (💡 Ý tưởng, 🎨 Đang thiết kế…) bằng nút “⋯” ở Từ khoá đang lên, Watchlist, Mẫu Etsy đang lên hoặc trang Phân tích ngách."
          action={
            <ButtonLink size="sm" variant="primary" href="/signals">
              Xem mẫu Etsy đang lên
            </ButtonLink>
          }
        />
      )}

      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.status} id={`work-${g.status}`} aria-labelledby={`work-${g.status}-title`} className="scroll-mt-20">
            <h2 id={`work-${g.status}-title`} className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-ink">
              <span>
                <span aria-hidden="true">{WORK_STATUS[g.status].icon}</span> {WORK_STATUS[g.status].label}
              </span>
              <span className="font-mono text-xs font-normal text-ink-2">{g.items.length}</span>
            </h2>
            <Card padded={false} className="divide-y divide-rule">
              {g.items.map((item) => (
                <WorkRow key={`${item.subject_kind}:${item.subject_id}`} item={item} />
              ))}
            </Card>
          </section>
        ))}
      </div>
    </div>
  );
}

function WorkRow({ item }: { item: WorkItem }) {
  const title = item.title || (item.subject_kind === "keyword" ? `Keyword #${item.subject_id}` : `Sản phẩm #${item.subject_id}`);
  return (
    <div className="flex items-start gap-3 p-3 transition-colors hover:bg-paper/50">
      {item.image_url ? (
        <ImageZoom src={item.image_url} alt={title} href={item.external_url ?? undefined} className="size-12 shrink-0 sm:size-14">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.image_url} alt="" loading="lazy" className="size-12 rounded-lg border border-rule object-cover sm:size-14" />
        </ImageZoom>
      ) : (
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-rule bg-paper text-sm font-semibold text-ink-2 sm:size-14"
        >
          {item.subject_kind === "keyword" ? "#" : "—"}
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
          <span className="rounded-md bg-paper px-1.5 font-medium leading-[18px]">
            {item.subject_kind === "keyword" ? "Ngách" : "Mẫu Etsy"}
          </span>
          <span>{timeAgo(item.updated_at)}</span>
        </p>
        {item.link ? (
          <Link href={item.link} className="line-clamp-2 text-sm font-semibold text-ink hover:text-cyan hover:underline">
            {title}
          </Link>
        ) : (
          <p className="line-clamp-2 text-sm font-semibold text-ink">{title}</p>
        )}
        <WorkStatus kind={item.subject_kind} id={item.subject_id} title={title} withNote />
      </div>
      {item.external_url && (
        <a
          href={item.external_url}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-xs font-medium text-cyan hover:underline"
        >
          Etsy ↗
        </a>
      )}
    </div>
  );
}
