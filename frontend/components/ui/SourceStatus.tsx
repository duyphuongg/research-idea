"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, type ScanStatus, type SourceHealth } from "@/lib/api";
import { parseUtc } from "@/lib/format";
import { sourceLabel } from "@/lib/sources";

const MARK: Record<ScanStatus, { glyph: string; text: string; cls: string }> = {
  ok: { glyph: "✓", text: "thành công", cls: "bg-go/15 text-go" },
  partial: { glyph: "!", text: "một phần", cls: "bg-yellow/15 text-yellow" },
  failed: { glyph: "✕", text: "lỗi", cls: "bg-stop/15 text-stop" },
  running: { glyph: "…", text: "đang quét", cls: "bg-cyan/15 text-cyan" },
};

/** Compact age: "12 phút", "5 giờ", "3 ngày". */
function shortAgo(iso: string | null): string {
  if (!iso) return "—";
  const minutes = Math.max(0, Math.floor((Date.now() - parseUtc(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes} phút`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} giờ`;
  return `${Math.floor(minutes / 1440)} ngày`;
}

function needsAttention(s: SourceHealth): boolean {
  return !s.configured || s.last_status === "failed" || s.last_status === "partial";
}

type Result = { data?: SourceHealth[]; error?: string };

function useSourceHealth(): Result | null {
  const [result, setResult] = useState<Result | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .sourceHealth()
      .then((data) => alive && setResult({ data }))
      .catch((err) => alive && setResult({ error: String(err) }));
    return () => {
      alive = false;
    };
  }, []);
  return result;
}

function summarize(result: Result | null) {
  const sources = (result?.data ?? []).filter((s) => s.enabled);
  const problems = sources.filter(needsAttention);
  const latest = sources
    .map((s) => s.last_finished_at)
    .filter((t): t is string => t !== null)
    .sort()
    .at(-1);
  let text = "Đang tải…";
  if (result?.error) text = "Không kết nối được backend";
  else if (result?.data && sources.length === 0) text = "Chưa bật nguồn nào";
  else if (sources.length > 0) text = problems.length > 0 ? `${problems.length} nguồn cần xem` : `${sources.length} nguồn ổn`;
  const bad = Boolean(result?.error) || problems.length > 0;
  return { sources, latest, text, bad, loaded: result !== null };
}

/** One row per enabled source: name, time since its last run, status. */
export function SourceList({ sources }: { sources: SourceHealth[] }) {
  return (
    <ul className="space-y-1.5">
      {sources.map((s) => {
        const mark = s.last_status ? MARK[s.last_status] : null;
        return (
          <li key={s.name} className="flex items-center gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate text-ink" title={sourceLabel(s.name)}>
              {sourceLabel(s.name)}
            </span>
            <span className={`shrink-0 font-mono ${s.configured ? "text-ink-2" : "text-yellow"}`}>
              {!s.configured ? "chưa cài" : s.last_status ? `${shortAgo(s.last_finished_at)} trước` : "chưa quét"}
            </span>
            {s.configured && mark && (
              <span
                className={`inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold leading-none ${mark.cls}`}
                title={mark.text}
              >
                <span aria-hidden="true">{mark.glyph}</span>
                <span className="sr-only">{mark.text}</span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Drawer version: summary line + the list, always open. */
export function SourceStatusList() {
  const { sources, text, bad, latest } = summarize(useSourceHealth());
  return (
    <div>
      <p className={`mb-2 text-xs font-medium ${bad ? "text-yellow" : "text-ink-2"}`}>
        Nguồn dữ liệu: {text}
        {latest && <span className="font-normal text-ink-2"> · cập nhật {shortAgo(latest)} trước</span>}
      </p>
      <SourceList sources={sources} />
    </div>
  );
}

/** Top-bar dot (green = all fine, amber = a source needs a look) that opens the per-source list. */
export default function SourceStatus() {
  const { sources, text, bad, latest, loaded } = summarize(useSourceHealth());
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="source-status-popover"
        title={`Nguồn dữ liệu: ${text}`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-9 items-center justify-center rounded-lg text-ink-2 hover:bg-paper hover:text-ink"
      >
        <span className="relative inline-flex size-2.5">
          <span className={`size-2.5 rounded-full ${!loaded ? "bg-rule" : bad ? "bg-yellow" : "bg-go"}`} />
        </span>
        <span className="sr-only">Nguồn dữ liệu: {text}</span>
      </button>
      {open && (
        <div
          id="source-status-popover"
          className="absolute right-0 top-11 z-50 w-80 rounded-lg border border-rule bg-sheet p-4 shadow-lg"
        >
          <p className={`text-sm font-semibold ${bad ? "text-yellow" : "text-ink"}`}>{text}</p>
          {latest && <p className="mb-3 text-xs text-ink-2">Cập nhật {shortAgo(latest)} trước</p>}
          <SourceList sources={sources} />
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="mt-3 inline-block text-xs font-medium text-cyan hover:underline"
          >
            Quản lý nguồn ở Cài đặt
          </Link>
        </div>
      )}
    </div>
  );
}
