"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import WatchCard from "@/components/WatchCard";
import WatchedShops from "@/components/WatchedShops";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui";
import { ApiError, api, type WatchItem, type WatchPage } from "@/lib/api";
import { formatDay } from "@/lib/format";

export default function WatchlistPage() {
  const [data, setData] = useState<WatchPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [newKeyword, setNewKeyword] = useState("");

  const load = useCallback(
    () =>
      api
        .getWatchlist()
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((err) => setError(String(err))),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  async function add(e: FormEvent) {
    e.preventDefault();
    const keyword = newKeyword.trim();
    if (!keyword) return;
    try {
      await api.addSeed(keyword);
      setNewKeyword("");
      setMessage(null);
      await load();
    } catch (err) {
      setMessage(err instanceof ApiError && err.status === 409 ? "Từ khoá đã có trong Watchlist" : String(err));
    }
  }

  async function remove(item: WatchItem) {
    if (!confirm(`Bỏ theo dõi “${item.keyword}”?`)) return;
    try {
      await api.deleteSeed(item.seed_id);
      setMessage(null);
      await load();
    } catch (err) {
      setMessage(String(err));
    }
  }

  return (
    <div>
      <PageHeader
        meta={data?.date && <>Dữ liệu ngày {formatDay(data.date)}</>}
        title="Watchlist"
        description="Mỗi keyword: ngách con tìm được và mẫu Etsy đang bứt phá. Thêm keyword để app quét thêm ngách."
        actions={
          <form onSubmit={add} className="flex w-full gap-2 md:w-auto">
            <input
              value={newKeyword}
              onChange={(e) => setNewKeyword(e.target.value)}
              placeholder="vd: volleyball mom"
              aria-label="Từ khoá mới"
              className="h-9 min-w-0 flex-1 rounded-lg border border-rule bg-sheet px-3 text-sm text-ink placeholder:text-ink-2/70 hover:border-ink-2 sm:w-64 sm:flex-none"
            />
            <Button type="submit" variant="primary">
              Theo dõi
            </Button>
          </form>
        }
      />

      {message && (
        <Notice tone="warn" className="mb-4">
          {message}
        </Notice>
      )}
      {error && (
        <Notice tone="error" title="Không tải được dữ liệu" className="mb-4">
          <span className="break-all font-mono text-xs">{error}</span>
        </Notice>
      )}
      {!data && !error && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Đang tải" role="status">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-72 animate-pulse rounded-lg bg-rule/50" />
          ))}
        </div>
      )}
      {data && data.items.length === 0 && (
        <EmptyState
          title="Chưa theo dõi từ khoá nào"
          body="Thêm một ngách, ví dụ football mom hoặc pickleball. Dữ liệu có sau lần quét kế tiếp (8:00 hoặc 20:00)."
        />
      )}
      {data && data.items.length > 0 && (
        <p className="mb-3 text-xs text-ink-2">
          <span className="font-mono text-ink">{data.items.length}</span> từ khoá đang theo dõi
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.items.map((item) => <WatchCard key={item.seed_id} item={item} onRemove={remove} />)}
      </div>

      <WatchedShops className="mt-10" />
    </div>
  );
}
