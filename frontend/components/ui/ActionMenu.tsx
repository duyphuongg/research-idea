"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type ActionItem =
  | { kind?: "action"; label: ReactNode; onSelect: () => void; checked?: boolean; disabled?: boolean }
  | { kind: "separator" }
  | { kind: "heading"; label: ReactNode };

/**
 * One "⋯" button per row instead of several inline buttons. Opens a small menu; arrow keys move, Enter picks,
 * Escape or a click outside closes. `align="end"` keeps the menu inside the right edge of tables and cards.
 */
export default function ActionMenu({
  items,
  label,
  align = "end",
  className = "",
}: {
  items: ActionItem[];
  /** Accessible name, e.g. "Thao tác cho spooky christmas". */
  label: string;
  align?: "start" | "end";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const actionIdx = items.flatMap((item, i) => (item.kind === "separator" || item.kind === "heading" ? [] : [i]));

  useEffect(() => {
    if (!open) return;
    refs.current[actionIdx[0]]?.focus();
    const onClick = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
    // focus only when opening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const current = actionIdx.findIndex((i) => refs.current[i] === document.activeElement);
    const step = e.key === "ArrowDown" ? 1 : -1;
    const next = actionIdx[(current + step + actionIdx.length) % actionIdx.length];
    refs.current[next]?.focus();
  }

  return (
    <div ref={root} className={`relative inline-flex ${className}`} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-8 items-center justify-center rounded-md border border-transparent text-lg leading-none text-ink-2 hover:border-rule hover:bg-paper hover:text-ink"
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div
          id={id}
          role="menu"
          aria-label={label}
          className={`absolute top-9 z-40 min-w-52 rounded-md border border-rule bg-sheet py-1 text-sm shadow-lg ${
            align === "end" ? "right-0" : "left-0"
          }`}
        >
          {items.map((item, i) => {
            if (item.kind === "separator") return <div key={i} role="separator" className="my-1 h-px bg-rule" />;
            if (item.kind === "heading")
              return (
                <div key={i} className="px-3 pb-1 pt-2 text-xs font-semibold text-ink-2">
                  {item.label}
                </div>
              );
            return (
              <button
                key={i}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked}
                disabled={item.disabled}
                onClick={() => {
                  item.onSelect();
                  close();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-ink hover:bg-paper focus:bg-paper focus:outline-none disabled:cursor-not-allowed disabled:text-ink-2"
              >
                {item.checked !== undefined && (
                  <span aria-hidden="true" className="w-3 text-cyan">
                    {item.checked ? "✓" : ""}
                  </span>
                )}
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
