import type { ReactNode } from "react";

export type MetricCell = { label: string; value: ReactNode; sub?: ReactNode; title?: string };

/** Card footer: 2–3 cells side by side, split by thin rules (label, value, change). */
export default function MetricGrid({ cells, className = "" }: { cells: MetricCell[]; className?: string }) {
  return (
    <dl className={`grid divide-x divide-rule border-t border-rule ${cells.length === 2 ? "grid-cols-2" : "grid-cols-3"} ${className}`}>
      {cells.map((c) => (
        <div key={c.label} className="min-w-0 px-2.5 py-2 max-sm:px-1.5" title={c.title}>
          <dt className="truncate text-[11px] leading-4 text-ink-2 max-sm:text-[10px]">{c.label}</dt>
          <dd className="min-w-0">
            <span className="block truncate font-mono text-[13px] font-semibold leading-5 text-ink max-sm:text-xs">{c.value}</span>
            {c.sub && <span className="block truncate font-mono text-[11px] leading-4">{c.sub}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
