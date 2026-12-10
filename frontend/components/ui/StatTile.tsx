import Link from "next/link";
import type { ReactNode } from "react";

/** Overview number: small label, big value, optional sub line (delta, unit). Links when `href` is given. */
export default function StatTile({
  label,
  value,
  sub,
  href,
  className = "",
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  href?: string;
  className?: string;
}) {
  const body = (
    <>
      <p className="text-xs font-medium text-ink-2">{label}</p>
      <p className="mt-1 font-mono text-2xl font-semibold tracking-tight text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-2">{sub}</p>}
    </>
  );
  const cls = `block rounded-lg border border-rule bg-sheet p-4 shadow-card ${className}`;
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:border-cyan/40`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
