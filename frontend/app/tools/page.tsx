"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent, type ReactNode } from "react";
import IpBadge from "@/components/IpBadge";
import { CARD_CLASS, SignalPill } from "@/components/SignalCard";
import { Button, ButtonLink, Card, CopyButton, EmptyState, Meter, Notice, PageHeader, Section, StatTile, Tabs } from "@/components/ui";
import { ApiError, api, type TagResearch, type TagScoreResult, type TagSet, type TagVerdict } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { useApi } from "@/lib/useApi";
import { formatInt, formatNumber, formatPrice } from "@/lib/format";

type Tool = "score" | "research";

const INPUT =
  "w-full rounded-lg border border-rule bg-sheet px-3 text-sm text-ink placeholder:text-ink-2/70 hover:border-ink-2/60";

// P5 table pieces: header row on paper, 12px medium gray labels; 14px rows with a light hover.
const TH = "px-3 py-2 text-xs font-medium text-ink-2";
const TD = "px-3 py-2.5 align-top";
const ROW = "hover:bg-paper/50";

function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <Card padded={false} className="overflow-hidden">
      <table className="w-full text-left text-sm">
        <thead className="bg-paper/60">
          <tr className="border-b border-rule">{head}</tr>
        </thead>
        <tbody className="divide-y divide-rule">{children}</tbody>
      </table>
    </Card>
  );
}

/** A count with a bar relative to the largest count in the same table. */
function CountBar({ value, max }: { value: number; max: number }) {
  return <Meter value={max > 0 ? value / max : 0} size="sm" label={formatInt(value)} className="justify-end" />;
}

export default function ToolsPage() {
  return (
    <Suspense fallback={null}>
      <ToolsView />
    </Suspense>
  );
}

function ToolsView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tagParam = params.get("tag")?.trim() ?? "";
  const tool: Tool = tagParam || params.get("tool") === "research" ? "research" : "score";

  function go(next: { tool?: Tool; tag?: string }) {
    const q = new URLSearchParams();
    if (next.tool === "research" || next.tag) q.set("tool", "research");
    if (next.tag) q.set("tag", next.tag);
    router.push(q.toString() ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  return (
    <div>
      <PageHeader
        title="Công cụ tag"
        description="Kiểm tra bộ 13 tag Etsy của bạn và tìm tag tốt hơn, dựa trên tag của các mẫu áo app đang theo dõi."
      />
      <Tabs<Tool>
        label="Công cụ"
        value={tool}
        onChange={(v) => go({ tool: v })}
        items={[
          { value: "score", label: "Chấm bộ tag" },
          { value: "research", label: "Nghiên cứu một tag" },
        ]}
        className="mb-5"
      />
      {tool === "score" ? <ScoreTool onResearch={(tag) => go({ tag })} /> : <ResearchTool key={tagParam} tag={tagParam} onSearch={(tag) => go({ tag })} />}
    </div>
  );
}

/* ── Score a 13-tag set ── */

const VERDICT: Record<TagVerdict, { label: string; cls: string; dot: string }> = {
  good: { label: "Tốt", cls: "border-go/40 bg-go/10", dot: "bg-go" },
  weak: { label: "Yếu", cls: "border-yellow/60 bg-yellow/15", dot: "bg-yellow" },
  replace: { label: "Nên thay", cls: "border-stop/40 bg-stop/10", dot: "bg-stop" },
};

function VerdictPill({ verdict }: { verdict: TagVerdict }) {
  const v = VERDICT[verdict];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium leading-4 text-ink ${v.cls}`}>
      <span aria-hidden="true" className={`size-1.5 rounded-full ${v.dot}`} />
      {v.label}
    </span>
  );
}

function splitTags(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function ScoreTool({ onResearch }: { onResearch: (tag: string) => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<TagScoreResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const tags = splitTags(text);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (tags.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await api.scoreTags(tags));
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  function addTag(tag: string) {
    setText((t) => (t.trim() ? `${t.trim().replace(/,$/, "")}, ${tag}` : tag));
  }

  async function copy() {
    if (!(await copyText(tags.join(", ")))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const maxHot = result ? Math.max(0, ...result.tags.map((t) => t.hot_listings)) : 0;
  const count = (v: TagVerdict) => result?.tags.filter((t) => t.verdict === v).length ?? 0;

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className="rounded-lg border border-rule bg-sheet p-4 shadow-card">
        <label htmlFor="tags" className="mb-1.5 block text-xs font-medium text-ink-2">
          Bộ tag của bạn
        </label>
        <textarea
          id="tags"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Dán tối đa 13 tag, cách nhau bằng dấu phẩy hoặc xuống dòng.\nvd: dog mom shirt, funny dog tee, dog lover gift"}
          className={`${INPUT} py-2 leading-6`}
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className={`text-xs ${tags.length > 13 ? "text-stop" : "text-ink-2"}`}>
            <span className="font-mono">{tags.length}/13</span> tag{tags.length > 13 && " — chỉ chấm 13 tag đầu"}
          </span>
          <span className="flex gap-2">
            {tags.length > 0 && (
              <Button variant="secondary" onClick={() => void copy()}>
                {copied ? "Đã sao chép" : "Sao chép bộ tag"}
              </Button>
            )}
            <Button type="submit" variant="primary" disabled={busy || tags.length === 0}>
              {busy ? "Đang chấm…" : "Chấm điểm"}
            </Button>
          </span>
        </div>
      </form>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          {error && (
            <Notice tone="error" title="Không chấm được">
              {error}
            </Notice>
          )}
          {!result && !error && (
            <EmptyState
              title="Dán bộ tag rồi bấm Chấm điểm"
              body="Mỗi tag được so với tag của các mẫu áo Etsy app đang theo dõi: bao nhiêu mẫu dùng, bao nhiêu mẫu bán tốt dùng, có quá 20 ký tự, trùng nghĩa hay dính thương hiệu không. Mẫu bán tốt = Mới bứt phá, Tăng đều hoặc Bán ổn định."
            />
          )}
          {result && (
            <>
              <Card className="flex flex-wrap items-center gap-x-8 gap-y-3">
                <div>
                  <p className="text-xs font-medium text-ink-2">Điểm bộ tag</p>
                  <p className="mt-1 font-mono text-3xl font-semibold leading-none tracking-tight text-ink">
                    {result.score}
                    <span className="ml-1 text-sm font-normal text-ink-2">/100</span>
                  </p>
                </div>
                <div className="min-w-0 flex-1 basis-56 space-y-1.5">
                  <p className="text-sm font-semibold text-ink">
                    {result.score >= 70 ? "Bộ tag tốt" : result.score >= 40 ? "Cần sửa vài tag" : "Nên làm lại bộ tag"}
                  </p>
                  <Meter value={result.score / 100} />
                  <p className="text-xs text-ink-2">
                    So với {formatInt(result.listings_total)} mẫu áo đang theo dõi. Đủ 13 tag tốt = 100.
                  </p>
                </div>
                <dl className="flex gap-5 text-xs">
                  {(["good", "weak", "replace"] as const).map((v) => (
                    <div key={v}>
                      <dt className="text-ink-2">{VERDICT[v].label}</dt>
                      <dd className="font-mono text-base font-semibold text-ink">{count(v)}</dd>
                    </div>
                  ))}
                </dl>
              </Card>

              <Table
                head={
                  <>
                    <th className={TH}>Tag</th>
                    <th className={`${TH} w-24`}>Đánh giá</th>
                    <th className={`${TH} w-40 text-right max-md:hidden`}>Mẫu bán tốt</th>
                    <th className={`${TH} w-24 text-right max-md:hidden`}>Mẫu dùng</th>
                  </>
                }
              >
                {result.tags.map((t) => (
                  <tr key={t.tag} className={ROW}>
                    <td className={TD}>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onResearch(t.tag)}
                          className="text-left font-semibold text-ink hover:text-cyan hover:underline"
                          title="Nghiên cứu tag này"
                        >
                          {t.tag}
                        </button>
                        <IpBadge level={t.ip_level} />
                      </span>
                      <p className="text-xs leading-5 text-ink-2">{t.reason}</p>
                      <p className="font-mono text-xs leading-5 text-ink-2 md:hidden">
                        <span className="text-ink">{formatInt(t.hot_listings)}</span> bán tốt · {formatInt(t.listings)} mẫu
                      </p>
                    </td>
                    <td className={TD}>
                      <VerdictPill verdict={t.verdict} />
                    </td>
                    <td className={`${TD} text-right max-md:hidden`}>
                      <CountBar value={t.hot_listings} max={maxHot} />
                    </td>
                    <td className={`${TD} text-right font-mono tabular-nums text-ink max-md:hidden`}>{formatInt(t.listings)}</td>
                  </tr>
                ))}
              </Table>
            </>
          )}
        </div>

        <aside className="min-w-0 space-y-4">
          {result && result.suggestions.length > 0 && (
            <Card>
              <p className="text-sm font-semibold text-ink">Tag nên cân nhắc thêm</p>
              <p className="mb-3 mt-0.5 text-xs text-ink-2">Hay đi cùng tag của bạn trong các mẫu bán tốt. Bấm để thêm vào bộ tag.</p>
              <ul className="flex flex-wrap gap-1.5">
                {result.suggestions.map((s) => (
                  <li key={s.tag}>
                    <button
                      type="button"
                      onClick={() => addTag(s.tag)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-sheet px-2 py-1 text-xs text-ink hover:border-cyan/40 hover:text-cyan"
                      title={`${s.hot_listings} mẫu bán tốt, ${s.listings} mẫu tất cả`}
                    >
                      + {s.tag}
                      <span className="font-mono text-[11px] text-ink-2">{s.hot_listings}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <SavedSets tags={tags} onLoad={(set) => setText(set.tags.join(", "))} />
        </aside>
      </div>
    </div>
  );
}

/* ── Saved 13-tag sets ── */

function SavedSets({ tags, onLoad }: { tags: string[]; onLoad: (set: TagSet) => void }) {
  const [sets, setSets] = useState<TagSet[] | null>(null);
  const [name, setName] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listTagSets()
      .then(setSets)
      .catch((err) => setError(String(err)));
  }, []);

  async function save(asNew: boolean) {
    setError(null);
    try {
      const saved = await api.saveTagSet({ name: name.trim(), tags: tags.slice(0, 13) }, asNew ? undefined : openId ?? undefined);
      setSets((all) => [saved, ...(all ?? []).filter((x) => x.id !== saved.id)]);
      setOpenId(saved.id);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 422 ? "Cần tên bộ tag và tối đa 13 tag." : String(err));
    }
  }

  async function remove(id: number) {
    await api.deleteTagSet(id).catch(() => {});
    setSets((all) => (all ?? []).filter((x) => x.id !== id));
    if (openId === id) setOpenId(null);
  }

  return (
    <Card padded={false}>
      <div className="p-4">
        <p className="mb-2 flex items-baseline justify-between text-sm font-semibold text-ink">
          Bộ tag đã lưu
          {sets && sets.length > 0 && <span className="font-mono text-xs font-normal text-ink-2">{sets.length}</span>}
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tên bộ tag, vd: Dog mom Christmas"
            aria-label="Tên bộ tag"
            className={`${INPUT} h-9 min-w-0 flex-1 basis-40`}
          />
          <Button disabled={!name.trim() || tags.length === 0} onClick={() => void save(openId === null)}>
            {openId === null ? "Lưu" : "Lưu đè"}
          </Button>
        </div>
        {openId !== null && (
          <Button size="sm" variant="ghost" className="mt-1 -ml-2.5 text-cyan" disabled={!name.trim() || tags.length === 0} onClick={() => void save(true)}>
            Lưu thành bộ mới
          </Button>
        )}
        {error && <p className="mt-1 text-xs text-stop">{error}</p>}
        {sets && sets.length === 0 && (
          <p className="mt-2 text-xs text-ink-2">Chưa lưu bộ nào. Đặt tên rồi bấm Lưu để dùng lại cho mẫu sau.</p>
        )}
      </div>
      {sets && sets.length > 0 && (
        <ul className="divide-y divide-rule border-t border-rule text-sm">
          {sets.map((set) => (
            <li key={set.id} className={`flex items-center gap-2 px-4 py-2 ${set.id === openId ? "bg-cyan/5" : "hover:bg-paper/50"}`}>
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => {
                  onLoad(set);
                  setName(set.name);
                  setOpenId(set.id);
                }}
                title="Mở bộ tag này"
              >
                <span className={`block truncate font-semibold ${set.id === openId ? "text-cyan" : "text-ink"}`}>{set.name}</span>
                <span className="block truncate text-xs text-ink-2">
                  {set.tags.length} tag: {set.tags.join(", ")}
                </span>
              </button>
              <Button size="sm" variant="ghost" onClick={() => void remove(set.id)} aria-label={`Xoá bộ ${set.name}`}>
                Xoá
              </Button>
            </li>
          ))}
        </ul>
      )}
      {sets && sets.length >= 2 && <CompareSets sets={sets} />}
    </Card>
  );
}

/** Pick two saved sets and see which tags they share and which only one has. */
function CompareSets({ sets }: { sets: TagSet[] }) {
  const [aId, setAId] = useState<number | null>(null);
  const [bId, setBId] = useState<number | null>(null);
  const a = sets.find((x) => x.id === aId) ?? sets[0];
  const b = sets.find((x) => x.id === bId) ?? sets.find((x) => x.id !== a.id)!;
  const norm = (t: string) => t.trim().toLowerCase();
  const inA = new Set(a.tags.map(norm));
  const inB = new Set(b.tags.map(norm));
  const both = [...inA].filter((t) => inB.has(t));
  const onlyA = [...inA].filter((t) => !inB.has(t));
  const onlyB = [...inB].filter((t) => !inA.has(t));
  const pick = (value: number, set: (id: number) => void) => (
    <select
      value={value}
      onChange={(e) => set(Number(e.target.value))}
      className={`${INPUT} h-8 min-w-0 flex-1`}
      aria-label="Chọn bộ tag để so"
    >
      {sets.map((x) => (
        <option key={x.id} value={x.id}>
          {x.name}
        </option>
      ))}
    </select>
  );
  const column = (title: string, list: string[]) => (
    <div className="min-w-0">
      <p className="mb-1 text-xs text-ink-2">
        {title} <span className="font-mono">({list.length})</span>
      </p>
      {list.length === 0 ? (
        <p className="text-xs text-ink-2">—</p>
      ) : (
        <ul className="flex flex-wrap gap-1">
          {list.map((t) => (
            <li key={t} className="rounded-full border border-rule bg-sheet px-2 py-0.5 text-xs text-ink">
              {t}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <details className="border-t border-rule px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium text-cyan">So sánh 2 bộ tag</summary>
      <div className="mt-3 flex items-center gap-2">
        {pick(a.id, setAId)}
        <span className="text-xs text-ink-2">với</span>
        {pick(b.id, setBId)}
      </div>
      {a.id === b.id ? (
        <p className="mt-3 text-xs text-ink-2">Chọn hai bộ khác nhau.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {column("Có ở cả hai", both)}
          {column(`Chỉ có ở “${a.name}”`, onlyA)}
          {column(`Chỉ có ở “${b.name}”`, onlyB)}
        </div>
      )}
    </details>
  );
}

/* ── Research one tag ── */

/** Bars of new saves per scan day: is interest in this tag growing or fading? */
function SavesTrend({ trend }: { trend: TagResearch["trend"] }) {
  if (trend.length < 2) {
    return (
      <Section id="trend" title="Lượt lưu mới 30 ngày">
        <Card>
          <p className="text-sm text-ink-2">Chưa đủ dữ liệu: cần ít nhất 3 lần quét có mẫu dùng tag này.</p>
        </Card>
      </Section>
    );
  }
  const max = Math.max(1, ...trend.map((d) => d.new_saves));
  const half = Math.floor(trend.length / 2);
  const sum = (xs: typeof trend) => xs.reduce((a, d) => a + d.new_saves, 0);
  const first = sum(trend.slice(0, half)) / Math.max(1, half);
  const second = sum(trend.slice(half)) / Math.max(1, trend.length - half);
  const change = first > 0 ? (second - first) / first : null;
  const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return (
    <Section
      id="trend"
      title="Lượt lưu mới 30 ngày"
      aside={
        change !== null && (
          <span>
            Nửa sau so với nửa đầu:{" "}
            <span className={`font-mono font-semibold ${change >= 0 ? "text-go" : "text-stop"}`}>
              {change >= 0 ? "+" : ""}
              {Math.round(change * 100)}%
            </span>
          </span>
        )
      }
    >
      <Card>
        <p className="mb-3 text-xs text-ink-2">Tổng lượt lưu (yêu thích) mới mỗi lần quét, cộng trên mọi mẫu dùng tag này.</p>
        <div className="flex h-28 items-end gap-[3px]" role="img" aria-label="Biểu đồ lượt lưu mới theo ngày">
          {trend.map((d) => (
            <div
              key={d.date}
              title={`${day(d.date)}: ${formatInt(d.new_saves)} lượt lưu mới (${formatInt(d.listings)} mẫu)`}
              className="min-w-0 flex-1 rounded-t-sm bg-cyan/70 hover:bg-cyan"
              style={{ height: `${Math.max(2, (d.new_saves / max) * 100)}%` }}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between border-t border-rule pt-1 font-mono text-[11px] text-ink-2">
          <span>{day(trend[0].date)}</span>
          <span>đỉnh {formatInt(max)}/ngày</span>
          <span>{day(trend[trend.length - 1].date)}</span>
        </div>
      </Card>
    </Section>
  );
}

function ResearchTool({ tag, onSearch }: { tag: string; onSearch: (tag: string) => void }) {
  const [input, setInput] = useState(tag);
  const load = useApi(tag || null, () => api.researchTag(tag));
  const data = load.loading ? undefined : load.data;
  const error = load.loading ? undefined : load.error;
  const maxTogether = data ? Math.max(0, ...data.together.map((t) => t.hot_listings)) : 0;

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim().length >= 2) onSearch(input.trim());
        }}
        className="rounded-lg border border-rule bg-sheet p-4 shadow-card"
      >
        <label htmlFor="research-tag" className="mb-1.5 block text-xs font-medium text-ink-2">
          Tag cần nghiên cứu
        </label>
        <div className="flex max-w-2xl gap-2">
          <input
            id="research-tag"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="vd: comfort colors shirt"
            className={`${INPUT} h-9 min-w-0 flex-1`}
          />
          <Button type="submit" variant="primary">
            Tra cứu
          </Button>
        </div>
      </form>

      {!tag && (
        <EmptyState
          title="Nhập một tag để xem"
          body="Bao nhiêu mẫu áo đang dùng tag này, tag nào hay đi kèm, cụm từ nào nên đưa vào tiêu đề, và các mẫu bán tốt dùng nó. Mẫu bán tốt = Mới bứt phá, Tăng đều hoặc Bán ổn định."
        />
      )}
      {tag && error && (
        <Notice tone="error" title="Không tra cứu được">
          {error}
        </Notice>
      )}
      {tag && !data && !error && (
        <div className="space-y-4" role="status" aria-label="Đang tải">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-lg bg-rule/40" />
            ))}
          </div>
          <div className="h-40 animate-pulse rounded-lg bg-rule/40" />
        </div>
      )}
      {data && data.listings === 0 && (
        <EmptyState title={`Chưa mẫu áo nào dùng tag “${data.tag}”`} body="Thử cụm ngắn hơn hoặc phổ biến hơn, ví dụ bỏ bớt một từ." />
      )}
      {data && data.listings > 0 && (
        <div className="space-y-8">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex flex-wrap items-center gap-2 text-[18px] font-semibold leading-6 text-ink">
                {data.tag}
                <IpBadge level={data.ip_level} />
              </h2>
              <span className="flex gap-2">
                {data.keyword_id !== null && (
                  <ButtonLink href={`/trends/${data.keyword_id}`} size="sm">
                    Xu hướng tìm kiếm
                  </ButtonLink>
                )}
                <ButtonLink href={`/niche?keyword=${encodeURIComponent(data.tag)}`} size="sm" variant="primary">
                  Phân tích ngách
                </ButtonLink>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <StatTile label="Mẫu dùng tag" value={formatInt(data.listings)} />
              <StatTile label="Mẫu bán tốt" value={formatInt(data.hot_listings)} sub="Mới bứt phá, Tăng đều, Bán ổn định" />
              <StatTile
                label="So với trung bình"
                value={data.lift !== null && data.hot_listings > 0 ? `${data.lift.toFixed(1)}×` : "—"}
                sub="Mẫu bán tốt dùng tag này so với trung bình (1× = bằng)"
                className="max-md:col-span-2"
              />
            </div>
          </div>

          <SavesTrend trend={data.trend} />

          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Section id="together" title="Tag hay đi kèm">
              {data.together.length === 0 ? (
                <Card>
                  <p className="text-sm text-ink-2">—</p>
                </Card>
              ) : (
                <Table
                  head={
                    <>
                      <th className={TH}>Tag</th>
                      <th className={`${TH} text-right`}>Mẫu dùng chung</th>
                      <th className={`${TH} w-36 text-right`}>Bán tốt</th>
                    </>
                  }
                >
                  {data.together.map((t) => (
                    <tr key={t.tag} className={ROW}>
                      <td className="px-3 py-2">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/tools?tool=research&tag=${encodeURIComponent(t.tag)}`}
                            className="font-semibold text-ink hover:text-cyan hover:underline"
                          >
                            {t.tag}
                          </Link>
                          <IpBadge level={t.ip_level} />
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">{formatInt(t.listings)}</td>
                      <td className="px-3 py-2 text-right">
                        <CountBar value={t.hot_listings} max={maxTogether} />
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>

            <Section id="titles" title="Gợi ý tiêu đề">
              <Card padded={false}>
                {data.titles.length > 0 ? (
                  <ul className="divide-y divide-rule">
                    {data.titles.map((t) => (
                      <li key={t} className="flex items-start gap-3 px-4 py-3">
                        <p className="min-w-0 flex-1 text-sm leading-6 text-ink">{t}</p>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <CopyButton text={t} label="Copy" variant="ghost" />
                          <span className="font-mono text-[11px] text-ink-2">{t.length}/140</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-4 py-3 text-sm text-ink-2">—</p>
                )}
                <div className="space-y-3 border-t border-rule bg-paper/40 px-4 py-3">
                  <p className="text-xs text-ink-2">
                    Ghép từ tag này và các cụm hay đi kèm (đã bỏ cụm dính thương hiệu). Sửa lại cho khớp mẫu của bạn.
                  </p>
                  {data.title_phrases.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5">
                      {data.title_phrases.map((p) => (
                        <li key={p} className="rounded-full border border-rule bg-sheet px-2 py-0.5 text-xs text-ink">
                          {p}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>
            </Section>
          </div>

          {data.hot.length > 0 && (
            <Section id="hot" title="Mẫu bán tốt dùng tag này" aside={<span className="font-mono">{data.hot.length}</span>}>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-6">
                {data.hot.map((m) => (
                  <li key={m.id} className="min-w-0">
                    <a href={m.url} target="_blank" rel="noreferrer" className={`${CARD_CLASS} h-full`}>
                      <div className="relative aspect-[4/5] overflow-hidden bg-paper">
                        {m.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-ink-2">Không có ảnh</div>
                        )}
                        <span className="absolute left-2 top-2">
                          <SignalPill status={m.status} />
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col gap-1 px-3 py-2.5">
                        <p className="font-mono text-xs font-semibold text-ink">{formatPrice(m.price, m.currency)}</p>
                        <p className="line-clamp-2 text-xs leading-4 text-ink group-hover:text-cyan">{m.title}</p>
                        <p className="mt-auto flex items-baseline justify-between gap-2 pt-1">
                          <span className="font-mono text-[15px] font-semibold leading-5 text-ink">
                            {m.speed !== null ? `+${formatNumber(m.speed)}` : "—"}
                            <span className="ml-1 font-sans text-[11px] font-normal text-ink-2">lưu/ngày</span>
                          </span>
                          <span className="text-[11px] text-ink-2">{m.age_days !== null ? `${m.age_days} ngày` : "—"}</span>
                        </p>
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
