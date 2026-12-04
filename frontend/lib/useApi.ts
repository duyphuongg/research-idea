"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { ApiError } from "./api";

export type ApiState<T> = {
  /** The last loaded data. While the next key loads it stays, so a page can dim instead of blanking. */
  data: T | undefined;
  /** Error of the last load (a 404 sets `notFound` instead). */
  error: string | undefined;
  notFound: boolean;
  /** No result yet for the current key. */
  loading: boolean;
  /** Update the loaded data in place, e.g. after toggling "watch". */
  mutate: (fn: (data: T) => T) => void;
};

type Result<T> = { key: string; data?: T; error?: string; notFound?: boolean };

/**
 * Load `fetcher()` whenever `key` changes (`null` = load nothing). A response for an older key is dropped.
 * `key` must capture everything the fetcher reads.
 */
export function useApi<T>(key: string | null, fetcher: () => Promise<T>): ApiState<T> {
  const [result, setResult] = useState<Result<T> | null>(null);
  const load = useEffectEvent(fetcher);

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    load()
      .then((data) => !cancelled && setResult({ key, data }))
      .catch(
        (err) =>
          !cancelled &&
          setResult(err instanceof ApiError && err.status === 404 ? { key, notFound: true } : { key, error: String(err) }),
      );
    return () => {
      cancelled = true;
    };
  }, [key]);

  const idle = key === null; // nothing requested: show nothing, not the previous key's data
  return {
    data: idle ? undefined : result?.data,
    error: idle ? undefined : result?.error,
    notFound: result?.key === key && !!result?.notFound,
    loading: key !== null && result?.key !== key,
    mutate: (fn) => setResult((r) => (r?.data === undefined ? r : { ...r, data: fn(r.data) })),
  };
}
