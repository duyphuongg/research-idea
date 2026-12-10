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

/** Removable active filter: "Shop: X ×". */
export function FilterChip({ children, onRemove, label = "Bỏ lọc này" }: { children: ReactNode; onRemove: () => void; label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-cyan/30 bg-cyan/5 py-0.5 pl-2.5 pr-1 text-xs text-ink">
      {children}
      <button
        type="button"
        onClick={onRemove}
        aria-label={label}
        className="inline-flex size-5 items-center justify-center rounded-full text-ink-2 hover:bg-cyan/10 hover:text-ink"
      >
        ×
      </button>
    </span>
  );
}
