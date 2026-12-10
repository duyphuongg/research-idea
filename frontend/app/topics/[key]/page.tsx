"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import IpBadge from "@/components/IpBadge";
import { CARD_CLASS, SignalPill } from "@/components/SignalCard";
import { ButtonLink, Button, Card, Delta, EmptyState, Hint, Notice, PageHeader, Section, StatTile, Tabs } from "@/components/ui";
import { ApiError, api, type TopicDetail, type TopicMember, type TopicStage } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { formatDay, formatInt, formatNumber, formatPrice } from "@/lib/format";

/** Life of a niche, in order. "Hạ nhiệt" is where it ends up once interest fades. */
const STAGES: { value: TopicStage; label: string; hint: string }[] = [
  { value: "new", label: "Mới thấy", hint: "Xuất hiện trong 3 ngày gần đây" },
  { value: "rising", label: "Đang lên", hint: "Đang được lưu nhanh nhưng chưa có mặt đều" },
  { value: "confirmed", label: "Đã xác nhận", hint: "Có mặt ≥ 5 trong 7 ngày gần đây" },
  { value: "cooling", label: "Hạ nhiệt", hint: "Tốc độ lưu giảm ≥ 20% so với đỉnh tuần này, hoặc lượt lưu giảm so với tuần trước" },
];

const STAGE_ADVICE: Record<TopicStage, string> = {
  new: "Vừa nổi lên. Làm thử 1–2 mẫu nếu hợp gu, theo dõi thêm vài lần quét.",
  rising: "Đang được lưu nhanh. Đây là lúc làm mẫu để kịp trước khi đông người bán.",
  confirmed: "Đã đứng vững cả tuần. Nhu cầu thật — làm thêm biến thể để chiếm chỗ.",
  cooling: "Đang nguội. Chỉ làm nếu có góc mới, đừng dồn nhiều mẫu.",
};


function decodeKey(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw ?? "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function TopicDetailPage() {
  const key = decodeKey(useParams<{ key: string }>().key);
  const load = useApi(key, () => api.getTopic(key));
  const [onlyNew, setOnlyNew] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function follow() {
    try {
      await api.addSeed(key);
      setMessage(`Đã thêm "${key}" vào Watchlist.`);
    } catch (err) {
      setMessage(err instanceof ApiError && err.status === 409 ? `"${key}" đã có trong Watchlist.` : String(err));
    }
  }

  const back = { href: "/topics", label: "Ngách mới nổi" };
  if (load.loading)
    return (
      <div role="status" aria-label="Đang tải">
        <PageHeader back={back} title={key} />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-[100px] animate-pulse rounded-lg bg-rule/40" />
          ))}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="aspect-[4/6] animate-pulse rounded-lg bg-rule/50" />
          ))}
        </div>
      </div>
    );
  if (load.notFound)
    return (
      <div>
        <PageHeader back={back} title={key} />
        <EmptyState
          title="Ngách này không có trong lần quét mới nhất"
          body="Ngách có thể đã hạ nhiệt và rời top 100. Bạn vẫn xem được thị trường của từ khoá này ở Phân tích ngách."
          action={
            <ButtonLink href={`/niche?keyword=${encodeURIComponent(key)}`} variant="primary" size="sm">
              Phân tích ngách
            </ButtonLink>
          }
        />
      </div>
    );
  if (!load.data)
    return (
      <div>
        <PageHeader back={back} title={key} />
        <Notice tone="error" title="Không tải được ngách">
          <span className="break-all font-mono text-xs">{load.error}</span>
        </Notice>
      </div>
    );

  const t = load.data;
  const members = onlyNew ? t.members.filter((m) => m.new) : t.members;

  return (
    <div>
      <PageHeader
        back={back}
        title={t.key}
        description={STAGE_ADVICE[t.stage]}
        meta={
          <span className="flex flex-wrap items-center gap-2">
            <span>
              Hạng {t.rank} ngày {formatDay(t.date)} · thấy lần đầu {formatDay(t.first_seen)}
            </span>
            <IpBadge level={t.ip_level === "green" ? null : (t.ip_level as "red" | "yellow")} />
          </span>
        }
        actions={
          <>
            <ButtonLink href={`/niche?keyword=${encodeURIComponent(t.key)}`} variant="primary">
              Phân tích ngách
            </ButtonLink>
            <Button variant="secondary" onClick={() => void follow()}>
              Thêm vào Watchlist
            </Button>
          </>
        }
      />
      {message && (
        <Notice tone="info" className="mb-4">
          {message}
        </Notice>
      )}

      <Card className="px-4 py-3">
        <StageTrack stage={t.stage} daysPresent={t.days_present} />
      </Card>

      <section aria-label="Thông số" className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label={
            <span className="inline-flex items-center gap-1">
              Tốc độ lưu <Hint term="toc_do" />
            </span>
          }
          value={`${t.score.toFixed(1)}×`}
          sub="1× = mẫu trung bình"
        />
        <StatTile
          label="Lượt lưu 7 ngày"
          value={`+${formatInt(Math.round(t.gain_7d))}`}
          sub={
            t.growth !== null ? (
              <>
                <Delta value={t.growth} /> so với tuần trước
              </>
            ) : (
              "chưa đủ 2 tuần dữ liệu"
            )
          }
        />
        <StatTile label="Mẫu · shop" value={`${t.listings} · ${t.shops}`} sub={`${t.rising} mẫu đang được lưu đều`} />
        <StatTile
          label="Thay đổi từ lần trước"
          value={t.joined === null ? "—" : `+${t.joined} / −${t.left_count ?? 0}`}
          sub={t.joined === null ? "có từ lần quét tới" : "mẫu mới vào / rời ngách"}
        />
      </section>

      {t.aliases.length > 0 && (
        <p className="mt-3 text-sm text-ink-2">Cùng nhóm: {t.aliases.join(", ")}</p>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-10">
          {t.series.length >= 2 && (
            <Section id="topic-history" title="Tốc độ lưu theo ngày">
              <Card>
                <History series={t.series} />
              </Card>
            </Section>
          )}

          <Section
            id="topic-members"
            title="Mẫu trong ngách"
            aside={
              t.joined !== null && t.joined > 0 ? (
                <Tabs<"all" | "new">
                  label="Lọc mẫu"
                  value={onlyNew ? "new" : "all"}
                  onChange={(v) => setOnlyNew(v === "new")}
                  items={[
                    { value: "all", label: "Tất cả", count: t.members.length },
                    { value: "new", label: "Mới vào", count: t.members.filter((m) => m.new).length },
                  ]}
                />
              ) : (
                <span>Xếp theo lượt lưu 7 ngày</span>
              )
            }
          >
            <MemberGrid members={members} />
            {t.listings > t.members.length && (
              <p className="mt-3 text-xs text-ink-2">
                Đang hiện {t.members.length} mẫu được lưu nhiều nhất trong {t.listings} mẫu.
              </p>
            )}
          </Section>
        </div>

        <aside className="space-y-8">
          <Section id="topic-shops" title="Shop bán ngách này">
            <Card padded={false}>
            <ol className="divide-y divide-rule text-sm">
              {t.top_shops.length === 0 && <li className="px-4 py-3 text-ink-2">—</li>}
              {t.top_shops.map((s) => (
                <li key={`${s.shop_id}-${s.name}`} className="flex items-baseline justify-between gap-3 px-4 py-2 hover:bg-paper/50">
                  {s.shop_id !== null ? (
                    <Link href={`/shops/${s.shop_id}`} className="truncate font-medium text-ink hover:text-cyan">
                      {s.name}
                    </Link>
                  ) : (
                    <span className="truncate text-ink">{s.name}</span>
                  )}
                  <span className="shrink-0 font-mono text-xs text-ink-2">{s.listings} mẫu</span>
                </li>
              ))}
            </ol>
            </Card>
          </Section>

          {t.related_tags.length > 0 && (
            <Section id="topic-tags" title="Tag hay đi kèm">
              <ul className="flex flex-wrap gap-1.5 rounded-lg border border-rule bg-sheet p-3 shadow-card">
                {t.related_tags.map((tag) => (
                  <li key={tag.tag}>
                    <Link
                      href={`/niche?keyword=${encodeURIComponent(tag.tag)}`}
                      className="inline-flex items-center gap-1 rounded-md border border-rule bg-sheet px-2 py-0.5 text-xs text-ink hover:border-cyan/40 hover:text-cyan"
                      title={`${tag.listings} mẫu trong ngách có tag này — bấm để phân tích`}
                    >
                      {tag.tag}
                      <span className="font-mono text-[11px] text-ink-2">{tag.listings}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {t.left && t.left.length > 0 && (
            <Section id="topic-left" title={`Mẫu vừa rời ngách (${t.left_count})`}>
              <ul className="space-y-2 rounded-lg border border-rule bg-sheet p-3 shadow-card">
                {t.left.map((m) => (
                  <li key={m.id}>
                    <a
                      href={m.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 text-xs text-ink-2 hover:text-ink"
                    >
                      {m.image_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.image_url} alt="" loading="lazy" className="size-9 shrink-0 rounded object-cover" />
                      )}
                      <span className="line-clamp-2">{m.title}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </aside>
      </div>
    </div>
  );
}

/** The four stages as a track; the current one is filled. It is a real sequence, so it is drawn as one. */
function StageTrack({ stage, daysPresent }: { stage: TopicStage; daysPresent: number }) {
  const current = STAGES.findIndex((s) => s.value === stage);
  return (
    <ol className="grid grid-cols-4 gap-1" aria-label="Vòng đời ngách">
      {STAGES.map((s, i) => {
        const here = i === current;
        const past = i < current;
        return (
          <li key={s.value} title={s.hint} aria-current={here ? "step" : undefined}>
            <div className={`h-1.5 rounded-full ${here ? "bg-cyan" : past ? "bg-cyan/30" : "bg-rule"}`} />
            <p className={`mt-1.5 text-xs ${here ? "font-semibold text-cyan" : "text-ink-2"}`}>
              {s.label}
              {here && s.value === "confirmed" && <span className="font-normal text-ink-2"> · {daysPresent}/7 ngày</span>}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/** Score per stored day as a line, with the day's rank under the hover title. */
function History({ series }: { series: TopicDetail["series"] }) {
  const W = 640;
  const H = 140;
  const pad = 8;
  const max = Math.max(...series.map((p) => p.score));
  const min = Math.min(0, ...series.map((p) => p.score));
  const x = (i: number) => pad + (i * (W - 2 * pad)) / (series.length - 1);
  const y = (v: number) => H - pad - ((v - min) / (max - min || 1)) * (H - 2 * pad);
  const line = series.map((p, i) => `${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" role="img" aria-label="Tốc độ lưu theo ngày">
        <line x1={pad} x2={W - pad} y1={y(1)} y2={y(1)} className="stroke-rule" strokeDasharray="4 4" />
        <polyline points={line} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-cyan" />
        {series.map((p, i) => (
          <circle key={p.date} cx={x(i)} cy={y(p.score)} r={3} className="fill-sheet stroke-cyan" strokeWidth={1.5}>
            <title>
              {formatDay(p.date)}: {p.score.toFixed(1)}×, hạng {p.rank}, {p.listings} mẫu
            </title>
          </circle>
        ))}
      </svg>
      <figcaption className="mt-1 flex justify-between text-xs text-ink-2">
        <span>{formatDay(series[0].date)}</span>
        <span>Đường gạch = mẫu trung bình (1×)</span>
        <span>{formatDay(series[series.length - 1].date)}</span>
      </figcaption>
    </figure>
  );
}

function MemberGrid({ members }: { members: TopicMember[] }) {
  if (members.length === 0) return <EmptyState title="Không có mẫu nào" />;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
      {members.map((m) => (
        <li key={m.id} className="min-w-0">
          <a href={m.url} target="_blank" rel="noreferrer" className={`${CARD_CLASS} h-full`}>
            <div className="relative aspect-[4/5] overflow-hidden bg-paper">
              {m.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-ink-2">Không có ảnh</div>
              )}
              {(m.new || (m.status && m.status !== "normal")) && (
                <span className="absolute left-2 top-2 flex flex-col items-start gap-1">
                  {m.status && m.status !== "normal" && <SignalPill status={m.status} />}
                  {m.new && (
                    <span className="inline-flex rounded-md bg-sheet px-1.5 py-0.5 text-[11px] font-semibold leading-4 text-cyan shadow-sm">
                      Mới vào ngách
                    </span>
                  )}
                </span>
              )}
            </div>
            <div className="flex flex-1 flex-col gap-1.5 px-3 pb-3 pt-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-[13px] font-semibold text-ink">{formatPrice(m.price, m.currency)}</span>
                <span className="min-w-0 truncate text-ink-2">{m.shop_name ?? "—"}</span>
              </div>
              <p className="line-clamp-2 min-h-10 text-sm leading-5 text-ink group-hover:text-cyan" title={m.title}>
                {m.title}
              </p>
              <div className="flex items-end justify-between gap-2">
                <p className="font-mono leading-none" title="Lượt lưu mỗi ngày">
                  <span className="text-lg font-semibold tracking-tight text-ink">
                    {m.speed !== null ? `+${formatNumber(m.speed)}` : "—"}
                  </span>
                  <span className="ml-1 text-xs text-ink-2">lưu/ngày</span>
                </p>
                <span className="shrink-0 text-xs text-ink-2" title="Số ngày từ lúc đăng">
                  {m.age_days !== null ? `${m.age_days} ngày` : "—"}
                </span>
              </div>
            </div>
          </a>
        </li>
      ))}
    </ul>
  );
}
