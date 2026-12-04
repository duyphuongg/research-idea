"use client";

import { useEffect, useState } from "react";
import { copyText } from "@/lib/clipboard";
import Button from "./Button";

/** Copies `text`, then shows "✓ Đã copy" (or the failure) for a moment. */
export default function CopyButton({ text, label, variant = "secondary" }: { text: string; label: string; variant?: "secondary" | "ghost" }) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => setState("idle"), 1600);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <Button size="sm" variant={variant} onClick={async () => setState((await copyText(text)) ? "ok" : "fail")}>
      <span aria-live="polite">{state === "ok" ? "✓ Đã copy" : state === "fail" ? "Không copy được" : label}</span>
    </Button>
  );
}
