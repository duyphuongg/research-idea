"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import IpBadge from "@/components/IpBadge";
import { ButtonLink, Button, Delta, EmptyState, Hint, Notice, PageHeader, Section, StatusBadge, Tabs } from "@/components/ui";
import { ApiError, api, type TopicDetail, type TopicMember, type TopicStage } from "@/lib/api";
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

type Load = { key: string; data?: TopicDetail; error?: string };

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
  const [load, setLoad] = useState<Load | null>(null);
  const [onlyNew, setOnlyNew] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getTopic(key)
      .then((data) => !cancelled && setLoad({ key, data }))
      .catch(
        (err) =>
          !cancelled &&
          setLoad({
            key,
            error: err instanceof ApiError && err.status === 404 ? "not_found" : String(err),
          }),
      );
    return () => {
      cancelled = true;
    };
  }, [key]);

  async function follow() {
    try {
      await api.addSeed(key);
      setMessage(`Đã thêm "${key}" vào Watchlist.`);
    } catch (err) {
      setMessage(err instanceof ApiError && err.status === 409 ? `"${key}" đã có trong Watchlist.` : String(err));
    }
  }

  const back = { href: "/topics", label: "Ngách mới nổi" };
  if (!load || load.key !== key) return <PageHeader back={back} title={key} description="Đang tải…" />;
  if (load.error === "not_found")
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
  if (load.error || !load.data)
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

      <StageTrack stage={t.stage} daysPresent={t.days_present} />

      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-rule bg-rule lg:grid-cols-4">
        <Stat label={<>Tốc độ lưu <Hint term="toc_do" /></>} value={`${t.score.toFixed(1)}×`} />
        <Stat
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
        <Stat label="Mẫu · shop" value={`${t.listings} · ${t.shops}`} sub={`${t.rising} mẫu đang được lưu đều`} />
        <Stat
          label="Thay đổi từ lần trước"
          value={t.joined === null ? "—" : `+${t.joined} / −${t.left_count ?? 0}`}
          sub={t.joined === null ? "có từ lần quét tới" : "mẫu mới vào / rời ngách"}
        />
      </dl>

      {t.aliases.length > 0 && (
        <p className="mt-3 text-sm text-ink-2">Cùng nhóm: {t.aliases.join(", ")}</p>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-10">
          {t.series.length >= 2 && (
            <Section id="topic-history" title="Tốc độ lưu theo ngày">
              <History series={t.series} />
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
            <ol className="space-y-1.5 text-sm">
              {t.top_shops.map((s) => (
                <li key={`${s.shop_id}-${s.name}`} className="flex items-baseline justify-between gap-3">
                  {s.shop_id !== null ? (
                    <Link href={`/shops/${s.shop_id}`} className="truncate text-ink hover:underline">
                      {s.name}
                    </Link>
                  ) : (
                    <span className="truncate text-ink">{s.name}</span>
                  )}
                  <span className="shrink-0 font-mono text-xs text-ink-2">{s.listings} mẫu</span>
                </li>
              ))}
            </ol>
          </Section>

          {t.related_tags.length > 0 && (
            <Section id="topic-tags" title="Tag hay đi kèm">
              <ul className="flex flex-wrap gap-1.5">
                {t.related_tags.map((tag) => (
                  <li key={tag.tag}>
                    <Link
                      href={`/niche?keyword=${encodeURIComponent(tag.tag)}`}
                      className="inline-flex items-center gap-1 rounded-full border border-rule bg-sheet px-2 py-0.5 text-xs text-ink hover:border-ink-2"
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
              <ul className="space-y-2">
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
            <div className={`h-1.5 rounded-full ${here ? "bg-ink" : past ? "bg-ink-2/40" : "bg-rule"}`} />
            <p className={`mt-1.5 text-xs ${here ? "font-semibold text-ink" : "text-ink-2"}`}>
              {s.label}
              {here && s.value === "confirmed" && <span className="font-normal text-ink-2"> · {daysPresent}/7 ngày</span>}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function Stat({ label, value, sub }: { label: React.ReactNode; value: string; sub?: React.ReactNode }) {
  return (
    <div className="bg-sheet p-4">
      <dt className="flex items-center gap-1 text-xs text-ink-2">{label}</dt>
      <dd className="mt-1 font-mono text-[22px] font-semibold leading-7 text-ink">{value}</dd>
      {sub && <dd className="mt-0.5 text-xs text-ink-2">{sub}</dd>}
    </div>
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
        <polyline points={line} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-ink" />
        {series.map((p, i) => (
          <circle key={p.date} cx={x(i)} cy={y(p.score)} r={3} className="fill-sheet stroke-ink" strokeWidth={1.5}>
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
  if (members.length === 0) return <p className="text-sm text-ink-2">Không có mẫu nào.</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {members.map((m) => (
        <li key={m.id} className="min-w-0">
          <a
            href={m.url}
            target="_blank"
            rel="noreferrer"
            className="block overflow-hidden rounded-md border border-rule bg-sheet hover:border-ink-2"
          >
            <div className="relative aspect-[4/5] bg-paper">
              {m.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
              )}
              {m.new && (
                <span className="absolute left-2 top-2 rounded-full bg-cyan px-2 text-[11px] font-semibold leading-[18px] text-white">
                  Mới vào
                </span>
              )}
            </div>
            <div className="space-y-1 p-2">
              <p className="font-mono text-[15px] font-semibold leading-5 text-ink">
                {m.speed !== null ? `+${formatNumber(m.speed)}` : "—"}
                <span className="ml-1 text-xs font-normal text-ink-2">lưu/ngày</span>
              </p>
              <p className="line-clamp-2 text-xs leading-4 text-ink" title={m.title}>
                {m.title}
              </p>
              <p className="truncate text-[11px] leading-4 text-ink-2">
                {m.age_days !== null ? `Đăng ${m.age_days} ngày · ` : ""}
                {formatPrice(m.price, m.currency)}
                {m.shop_name && <> · {m.shop_name}</>}
              </p>
              {m.status && m.status !== "normal" && <StatusBadge kind="signal" status={m.status} />}
            </div>
          </a>
        </li>
      ))}
    </ul>
  );
}
