"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

export type ActionItem =
  | { kind?: "action"; label: ReactNode; onSelect: () => void; checked?: boolean; disabled?: boolean }
  | { kind: "separator" }
  | { kind: "heading"; label: ReactNode };

/**
 * One "⋯" button per row instead of several inline buttons. Opens a small menu; arrow keys move, Enter picks,
 * Escape, a click outside or scrolling closes. The menu is fixed to the viewport (so a table's overflow can't clip
 * it) and opens upwards when there is no room below. `align="end"` lines it up with the button's right edge.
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
  const [pos, setPos] = useState<CSSProperties>({ visibility: "hidden" });
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const actionIdx = items.flatMap((item, i) => (item.kind === "separator" || item.kind === "heading" ? [] : [i]));

  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return;
    const b = button.current.getBoundingClientRect();
    const h = menu.current.offsetHeight;
    const up = b.bottom + 4 + h > window.innerHeight && b.top - 4 - h > 0;
    const vertical = up ? { bottom: window.innerHeight - b.top + 4 } : { top: b.bottom + 4 };
    const horizontal = align === "end" ? { right: window.innerWidth - b.right } : { left: b.left };
    setPos({ ...vertical, ...horizontal });
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    refs.current[actionIdx[0]]?.focus();
    const onClick = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false);
    const onScroll = (e: Event) => !menu.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onClick);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onClick);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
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
        onClick={() => {
          setPos({ visibility: "hidden" });
          setOpen((o) => !o);
        }}
        className="inline-flex size-8 items-center justify-center rounded-md border border-transparent text-lg leading-none text-ink-2 hover:border-rule hover:bg-paper hover:text-ink"
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label={label}
          style={{ position: "fixed", ...pos }}
          className="z-50 min-w-52 rounded-md border border-rule bg-sheet py-1 text-left text-sm shadow-lg"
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
