import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Page header: optional "back" link (detail pages only), title, one-line description, a quiet meta line
 * (e.g. the data date) and actions on the right. The title is the page's name in the menu.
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
    <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-1 inline-block text-sm text-ink-2 hover:text-ink hover:underline">
            ← {back.label}
          </Link>
        )}
        <h1 className="font-wide font-display text-[24px] font-extrabold leading-tight tracking-tight text-ink sm:text-[28px]">
          {title}
        </h1>
        {description && <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-2">{description}</p>}
        {meta && <p className="mt-1 text-xs text-ink-2">{meta}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
