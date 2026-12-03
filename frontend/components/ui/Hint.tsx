"use client";

import { useEffect, useId, useRef, useState } from "react";
import { GLOSSARY, type GlossaryKey } from "@/lib/glossary";

/**
 * A small "?" after a term; click (or tap, or Enter) opens a one-paragraph explanation from the glossary.
 * Escape or a click outside closes it. Works on phones, unlike a hover-only tooltip.
 */
export default function Hint({ term, className = "" }: { term: GlossaryKey; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  return (
    <span ref={box} className={`relative inline-flex align-middle ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label="Giải thích"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className="inline-flex size-4 items-center justify-center rounded-full border border-rule bg-sheet text-[10px] font-semibold leading-none text-ink-2 hover:border-ink-2 hover:text-ink"
      >
        ?
      </button>
      {open && (
        <span
          id={id}
          role="note"
          className="absolute left-1/2 top-6 z-50 w-64 -translate-x-1/2 rounded-md border border-rule bg-sheet p-3 text-left text-xs font-normal normal-case leading-5 tracking-normal text-ink shadow-lg"
        >
          {GLOSSARY[term]}
        </span>
      )}
    </span>
  );
}
