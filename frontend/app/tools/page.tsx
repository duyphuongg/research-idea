"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import IpBadge from "@/components/IpBadge";
import { Button, ButtonLink, EmptyState, Notice, PageHeader, Section, StatusBadge, Tabs } from "@/components/ui";
import { ApiError, api, type TagResearch, type TagScoreResult, type TagSet, type TagVerdict } from "@/lib/api";
import { formatInt, formatNumber, formatPrice } from "@/lib/format";

type Tool = "score" | "research";

const INPUT =
  "w-full rounded-md border border-rule bg-sheet px-3 text-sm text-ink placeholder:text-ink-2/70 hover:border-ink-2";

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
        className="mb-6"
      />
      {tool === "score" ? <ScoreTool onResearch={(tag) => go({ tag })} /> : <ResearchTool key={tagParam} tag={tagParam} onSearch={(tag) => go({ tag })} />}
    </div>
  );
}

/* ── Score a 13-tag set ── */

const VERDICT: Record<TagVerdict, { label: string; cls: string }> = {
  good: { label: "Tốt", cls: "border-go/50 bg-go/10" },
  weak: { label: "Yếu", cls: "border-yellow/60 bg-yellow/15" },
  replace: { label: "Nên thay", cls: "border-stop/50 bg-stop/10" },
};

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
    await navigator.clipboard.writeText(tags.join(", "));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <form onSubmit={submit} className="space-y-3">
        <label htmlFor="tags" className="block text-sm font-medium text-ink">
          Bộ tag của bạn
        </label>
        <textarea
          id="tags"
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Dán tối đa 13 tag, cách nhau bằng dấu phẩy hoặc xuống dòng.\nvd: dog mom shirt, funny dog tee, dog lover gift"}
          className={`${INPUT} py-2 leading-6`}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className={`text-xs ${tags.length > 13 ? "text-stop" : "text-ink-2"}`}>
            {tags.length}/13 tag{tags.length > 13 && " — chỉ chấm 13 tag đầu"}
          </span>
          <span className="flex gap-2">
            {tags.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => void copy()}>
                {copied ? "Đã sao chép" : "Sao chép bộ tag"}
              </Button>
            )}
            <Button type="submit" variant="primary" disabled={busy || tags.length === 0}>
              {busy ? "Đang chấm…" : "Chấm điểm"}
            </Button>
          </span>
        </div>
        {result && result.suggestions.length > 0 && (
          <div className="border-t border-rule pt-4">
            <p className="text-sm font-medium text-ink">Tag nên cân nhắc thêm</p>
            <p className="mb-2 text-xs text-ink-2">
              Hay đi cùng tag của bạn trong các mẫu đang lên. Bấm để thêm vào bộ tag.
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {result.suggestions.map((s) => (
                <li key={s.tag}>
                  <button
                    type="button"
                    onClick={() => addTag(s.tag)}
                    className="inline-flex items-center gap-1 rounded-full border border-rule bg-sheet px-2 py-0.5 text-xs text-ink hover:border-ink-2"
                    title={`${s.hot_listings} mẫu đang lên, ${s.listings} mẫu tất cả`}
                  >
                    + {s.tag}
                    <span className="font-mono text-[11px] text-ink-2">{s.hot_listings}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <SavedSets tags={tags} onLoad={(set) => setText(set.tags.join(", "))} />
      </form>

      <div>
        {error && (
          <Notice tone="error" title="Không chấm được">
            {error}
          </Notice>
        )}
        {!result && !error && (
          <EmptyState
            title="Dán bộ tag rồi bấm Chấm điểm"
            body="Mỗi tag được so với tag của các mẫu áo Etsy app đang theo dõi: bao nhiêu mẫu dùng, bao nhiêu mẫu đang lên dùng, có quá 20 ký tự, trùng nghĩa hay dính thương hiệu không."
          />
        )}
        {result && (
          <div>
            <div className="mb-4 flex items-end gap-4">
              <span className="font-display font-wider text-[56px] font-extrabold leading-none text-ink">
                {result.score}
              </span>
              <div className="pb-1">
                <p className="text-sm font-semibold text-ink">
                  {result.score >= 70 ? "Bộ tag tốt" : result.score >= 40 ? "Cần sửa vài tag" : "Nên làm lại bộ tag"}
                </p>
                <p className="text-xs text-ink-2">
                  /100, so với {formatInt(result.listings_total)} mẫu áo đang theo dõi. Đủ 13 tag tốt = 100.
                </p>
              </div>
            </div>
            <ol className="divide-y divide-rule rounded-md border border-rule bg-sheet">
              {result.tags.map((t) => (
                <li key={t.tag} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5">
                  <span
                    className={`mt-0.5 inline-flex w-16 shrink-0 justify-center rounded-full border text-[11px] font-medium leading-[18px] text-ink ${VERDICT[t.verdict].cls}`}
                  >
                    {VERDICT[t.verdict].label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onResearch(t.tag)}
                        className="font-medium text-ink hover:underline"
                        title="Nghiên cứu tag này"
                      >
                        {t.tag}
                      </button>
                      <IpBadge level={t.ip_level} />
                    </span>
                    <p className="text-xs leading-5 text-ink-2">{t.reason}</p>
                  </div>
                  <span className="shrink-0 text-right font-mono text-xs leading-5 text-ink-2">
                    <span className="text-ink">{formatInt(t.hot_listings)}</span> đang lên
                    <br />
                    {formatInt(t.listings)} mẫu
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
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
    <div className="border-t border-rule pt-4">
      <p className="mb-2 text-sm font-medium text-ink">Bộ tag đã lưu</p>
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Tên bộ tag, vd: Dog mom Christmas"
          aria-label="Tên bộ tag"
          className={`${INPUT} h-8 min-w-0 flex-1`}
        />
        <Button
          size="sm"
          disabled={!name.trim() || tags.length === 0}
          onClick={() => void save(openId === null)}
        >
          {openId === null ? "Lưu" : "Lưu đè"}
        </Button>
        {openId !== null && (
          <Button size="sm" variant="ghost" disabled={!name.trim() || tags.length === 0} onClick={() => void save(true)}>
            Lưu thành bộ mới
          </Button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-stop">{error}</p>}
      {sets && sets.length > 0 && (
        <ul className="mt-3 divide-y divide-rule rounded-md border border-rule bg-sheet text-sm">
          {sets.map((set) => (
            <li key={set.id} className={`flex items-center gap-2 px-3 py-2 ${set.id === openId ? "bg-paper" : ""}`}>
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
                <span className="block truncate font-medium text-ink">{set.name}</span>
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
      {sets && sets.length === 0 && (
        <p className="mt-2 text-xs text-ink-2">Chưa lưu bộ nào. Đặt tên rồi bấm Lưu để dùng lại cho mẫu sau.</p>
      )}
    </div>
  );
}

/* ── Research one tag ── */

function ResearchTool({ tag, onSearch }: { tag: string; onSearch: (tag: string) => void }) {
  const [input, setInput] = useState(tag);
  const [load, setLoad] = useState<{ tag: string; data?: TagResearch; error?: string } | null>(null);

  useEffect(() => {
    if (!tag) return;
    let cancelled = false;
    api
      .researchTag(tag)
      .then((data) => !cancelled && setLoad({ tag, data }))
      .catch((err) => !cancelled && setLoad({ tag, error: String(err) }));
    return () => {
      cancelled = true;
    };
  }, [tag]);

  const data = load?.tag === tag ? load.data : undefined;

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim().length >= 2) onSearch(input.trim());
        }}
        className="mb-6 flex max-w-xl gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="vd: comfort colors shirt"
          aria-label="Tag cần nghiên cứu"
          className={`${INPUT} h-9 min-w-0 flex-1`}
        />
        <Button type="submit" variant="primary">
          Tra cứu
        </Button>
      </form>

      {!tag && (
        <EmptyState
          title="Nhập một tag để xem"
          body="Bao nhiêu mẫu áo đang dùng tag này, tag nào hay đi kèm, cụm từ nào nên đưa vào tiêu đề, và các mẫu đang lên dùng nó."
        />
      )}
      {tag && load?.tag === tag && load.error && (
        <Notice tone="error" title="Không tra cứu được">
          {load.error}
        </Notice>
      )}
      {tag && !data && !load?.error && <p className="text-sm text-ink-2">Đang tải…</p>}
      {data && data.listings === 0 && (
        <EmptyState
          title={`Chưa mẫu áo nào dùng tag “${data.tag}”`}
          body="Thử cụm ngắn hơn hoặc phổ biến hơn, ví dụ bỏ bớt một từ."
        />
      )}
      {data && data.listings > 0 && (
        <div className="space-y-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="flex flex-wrap items-center gap-2 font-display font-wide text-[24px] font-extrabold text-ink">
                {data.tag}
                <IpBadge level={data.ip_level} />
              </h2>
              <p className="mt-1 text-sm text-ink-2">
                <span className="font-mono text-ink">{formatInt(data.listings)}</span> mẫu dùng,{" "}
                <span className="font-mono text-ink">{formatInt(data.hot_listings)}</span> mẫu đang lên
                {data.lift !== null && data.hot_listings > 0 && (
                  <>
                    {" "}
                    — mẫu đang lên dùng tag này <span className="font-mono text-ink">{data.lift.toFixed(1)}×</span> so
                    với trung bình
                  </>
                )}
                .
              </p>
            </div>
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

          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Section id="together" title="Tag hay đi kèm">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-ink-2">
                    <th className="pb-1 font-medium">Tag</th>
                    <th className="pb-1 text-right font-medium">Mẫu dùng chung</th>
                    <th className="pb-1 text-right font-medium">Đang lên</th>
                  </tr>
                </thead>
                <tbody>
                  {data.together.map((t) => (
                    <tr key={t.tag} className="border-t border-rule">
                      <td className="py-1.5">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/tools?tool=research&tag=${encodeURIComponent(t.tag)}`}
                            className="text-ink hover:underline"
                          >
                            {t.tag}
                          </Link>
                          <IpBadge level={t.ip_level} />
                        </span>
                      </td>
                      <td className="py-1.5 text-right font-mono text-xs">{formatInt(t.listings)}</td>
                      <td className="py-1.5 text-right font-mono text-xs">{formatInt(t.hot_listings)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>

            <Section id="phrases" title="Cụm từ cho tiêu đề">
              <p className="mb-3 text-xs text-ink-2">
                Cụm nhiều từ hay đi cùng tag này. Tiêu đề Etsy nên mở đầu bằng cụm người mua gõ tìm, ví dụ:
              </p>
              <p className="rounded-md border border-rule bg-sheet p-3 text-sm leading-6 text-ink">
                {[data.tag, ...data.title_phrases.slice(0, 3)].map((p) => p.replace(/\b\w/g, (c) => c.toUpperCase())).join(", ")}
              </p>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {data.title_phrases.map((p) => (
                  <li key={p} className="rounded-full border border-rule bg-sheet px-2 py-0.5 text-xs text-ink">
                    {p}
                  </li>
                ))}
              </ul>
            </Section>
          </div>

          {data.hot.length > 0 && (
            <Section id="hot" title="Mẫu đang lên dùng tag này">
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-6">
                {data.hot.map((m) => (
                  <li key={m.id} className="min-w-0">
                    <a
                      href={m.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block overflow-hidden rounded-md border border-rule bg-sheet hover:border-ink-2"
                    >
                      <div className="aspect-[4/5] bg-paper">
                        {m.image_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                        )}
                      </div>
                      <div className="space-y-1 p-2">
                        <p className="font-mono text-[15px] font-semibold leading-5 text-ink">
                          {m.speed !== null ? `+${formatNumber(m.speed)}` : "—"}
                          <span className="ml-1 text-xs font-normal text-ink-2">lưu/ngày</span>
                        </p>
                        <p className="line-clamp-2 text-xs leading-4 text-ink">{m.title}</p>
                        <p className="text-[11px] text-ink-2">
                          {m.age_days !== null ? `Đăng ${m.age_days} ngày · ` : ""}
                          {formatPrice(m.price, m.currency)}
                        </p>
                        <StatusBadge kind="signal" status={m.status} />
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
