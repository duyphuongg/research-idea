"use client";

import { useState } from "react";
import { ActionMenu, type ActionItem } from "@/components/ui";
import type { WorkKind } from "@/lib/api";
import { WORK_STATUS, WORK_STATUSES, clearWork, saveWork, useWorkItem } from "@/lib/work";

/**
 * One "⋯" menu per row: the row's own actions first, then "where am I with this" (Ý tưởng / Đang thiết kế /
 * Đã đăng / Bỏ qua) as a radio group. Replaces a status dropdown plus several buttons in every row.
 */
export default function WorkMenu({
  kind,
  id,
  title,
  actions = [],
}: {
  kind: WorkKind;
  id: number;
  title: string;
  actions?: ActionItem[];
}) {
  const item = useWorkItem(kind, id);
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<void>) {
    setError(null);
    action().catch((err) => setError(String(err)));
  }

  const items: ActionItem[] = [
    ...actions,
    ...(actions.length ? [{ kind: "separator" as const }] : []),
    { kind: "heading", label: "Trạng thái việc" },
    ...WORK_STATUSES.map((s) => ({
      label: `${WORK_STATUS[s].icon} ${WORK_STATUS[s].label}`,
      checked: item?.status === s,
      onSelect: () =>
        run(() => (item?.status === s ? clearWork(kind, id) : saveWork(kind, id, s, item?.note ?? null, title))),
    })),
  ];

  return (
    <span className="inline-flex items-center gap-1">
      {error && (
        <span role="alert" title={error} className="text-xs text-stop">
          Chưa lưu được
        </span>
      )}
      <ActionMenu label={`Thao tác cho ${title}`} items={items} />
    </span>
  );
}

/** Small chip with the current work status, or nothing. */
export function WorkChip({ kind, id }: { kind: WorkKind; id: number }) {
  const item = useWorkItem(kind, id);
  if (!item) return null;
  const s = WORK_STATUS[item.status];
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-rule bg-paper px-1.5 text-[11px] leading-4 text-ink">
      <span aria-hidden="true">{s.icon}</span>
      {s.label}
    </span>
  );
}
