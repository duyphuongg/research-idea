import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Page header: optional "back" link (detail pages only), title, one-line description, and, on the right, a quiet meta line
 * (e.g. the data date) above the actions. The title is the page's name in the menu.
 */
export default function PageHeader({
  back,
  title,
  description,
  meta,
  actions,
}: {
  back?: { href: string; label: string };
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-1 inline-block text-sm text-ink-2 hover:text-ink hover:underline">
            ← {back.label}
          </Link>
        )}
        <h1 className="text-xl font-semibold leading-tight tracking-tight text-ink">
          {title}
        </h1>
        {description && <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-2">{description}</p>}
      </div>
      {(meta || actions) && (
        <div className="flex shrink-0 flex-col gap-2 md:items-end">
          {meta && <p className="text-xs text-ink-2">{meta}</p>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
    </header>
  );
}
