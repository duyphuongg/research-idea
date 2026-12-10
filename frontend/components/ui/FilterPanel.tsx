import type { ReactNode } from "react";

/** White panel holding a page's filters; one `FilterRow` per group (label on the left, controls wrap). */
export default function FilterPanel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`space-y-3 rounded-lg border border-rule bg-sheet p-3 shadow-card sm:p-4 ${className}`}>{children}</div>;
}

export function FilterRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
      <span className="eyebrow w-24 shrink-0 text-ink-2">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
