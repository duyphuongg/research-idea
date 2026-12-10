"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import LogoMark from "./LogoMark";
import SourceStatus, { SourceStatusList } from "./SourceStatus";
import { api } from "@/lib/api";
import { ACCOUNT_ITEMS, NAV_GROUPS, activeGroup, itemActive, type NavItem } from "@/lib/nav";

const ICON: Record<string, ReactNode> = {
  "/alerts": <path d="M6 8a6 6 0 1112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 003.4 0" />,
  "/work": (
    <>
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
    </>
  ),
  "/watchlist": (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  "/settings": (
    <>
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
    </>
  ),
};

function Icon({ href }: { href: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON[href]}
    </svg>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
      <LogoMark size={26} />
      <span>
        POD <span className="text-cyan">Trend Radar</span>
      </span>
    </Link>
  );
}

function useUnread(pathname: string): number {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let cancelled = false;
    api
      .unreadAlerts()
      .then((r) => !cancelled && setUnread(r.unread))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);
  useEffect(() => {
    const reset = () => setUnread(0);
    window.addEventListener("alerts:read", reset);
    return () => window.removeEventListener("alerts:read", reset);
  }, []);
  return unread;
}

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <>
      <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-stop px-1 text-center font-mono text-[10px] font-semibold leading-4 text-white">
        {count > 99 ? "99+" : count}
      </span>
      <span className="sr-only"> ({count} chưa đọc)</span>
    </>
  );
}

function IconLink({ item, active, badge = 0 }: { item: NavItem; active: boolean; badge?: number }) {
  return (
    <Link
      href={item.href}
      title={item.label}
      aria-current={active ? "page" : undefined}
      className={`relative inline-flex size-9 items-center justify-center rounded-lg transition-colors ${
        active ? "bg-cyan/10 text-cyan" : "text-ink-2 hover:bg-paper hover:text-ink"
      }`}
    >
      <Icon href={item.href} />
      <span className="sr-only">{item.label}</span>
      <Badge count={badge} />
    </Link>
  );
}

function Navigation() {
  const pathname = usePathname();
  const search = useSearchParams();
  const group = activeGroup(pathname, search);
  const unread = useUnread(pathname);
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    drawer.current?.querySelector<HTMLAnchorElement>("a")?.focus();
    const button = menuButton.current;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      button?.focus();
    };
  }, [open]);

  const icons = ACCOUNT_ITEMS.filter((i) => i.href !== "/");

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-rule bg-sheet">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-6 px-4 lg:px-6">
          <Brand />
          <nav aria-label="Nguồn dữ liệu" className="hidden h-full items-stretch gap-1 lg:flex">
            {NAV_GROUPS.map((g) => {
              const active = group?.key === g.key;
              return (
                <Link
                  key={g.key}
                  href={g.items[0].href}
                  aria-current={active && g.items.length === 1 ? "page" : undefined}
                  className={`my-2.5 inline-flex items-center rounded-lg px-3 text-sm font-medium transition-colors ${
                    active ? "bg-cyan/10 text-cyan" : "text-ink hover:bg-paper"
                  }`}
                >
                  {g.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto hidden items-center gap-1 lg:flex">
            {icons.slice(0, 3).map((item) => (
              <IconLink
                key={item.href}
                item={item}
                active={itemActive(item, pathname, search)}
                badge={item.href === "/alerts" ? unread : 0}
              />
            ))}
            <SourceStatus />
            <IconLink item={icons[3]} active={itemActive(icons[3], pathname, search)} />
          </div>
          <div className="ml-auto flex items-center gap-1 lg:hidden">
            <IconLink item={icons[0]} active={itemActive(icons[0], pathname, search)} badge={unread} />
            <button
              ref={menuButton}
              type="button"
              aria-expanded={open}
              aria-controls="app-drawer"
              onClick={() => setOpen((o) => !o)}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-rule px-3 text-sm text-ink hover:bg-paper"
            >
              <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
                {open ? <path d="M3 1l10 10M13 1L3 11" /> : <path d="M0 1h16M0 6h16M0 11h16" />}
              </svg>
              {open ? "Đóng" : "Menu"}
            </button>
          </div>
        </div>
        {group && group.items.length > 1 && (
          <nav aria-label={group.label} className="hidden border-t border-rule lg:block">
            <ul className="mx-auto flex h-11 max-w-[1440px] items-stretch gap-6 px-6">
              {group.items.map((item) => {
                const active = itemActive(item, pathname, search, group.items);
                return (
                  <li key={item.href} className="flex">
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`-mb-px inline-flex items-center border-b-2 text-sm transition-colors ${
                        active ? "border-cyan font-medium text-cyan" : "border-transparent text-ink-2 hover:text-ink"
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </header>

      {open && <div aria-hidden="true" className="fixed inset-0 z-40 bg-ink/40 lg:hidden" onClick={() => setOpen(false)} />}
      {open && (
        <div
          id="app-drawer"
          ref={drawer}
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
          className="fixed inset-y-0 right-0 z-50 flex w-[300px] max-w-[85vw] flex-col overflow-y-auto bg-sheet p-4 shadow-xl lg:hidden"
        >
          <DrawerList items={ACCOUNT_ITEMS} pathname={pathname} search={search} unread={unread} />
          {NAV_GROUPS.map((g) => (
            <div key={g.key} className="mt-4">
              <p className="eyebrow mb-1 px-3 text-ink-2">{g.label}</p>
              <DrawerList items={g.items} pathname={pathname} search={search} />
            </div>
          ))}
          <div className="mt-5 border-t border-rule px-3 pt-4">
            <SourceStatusList />
          </div>
        </div>
      )}
    </>
  );
}

function DrawerList({
  items,
  pathname,
  search,
  unread = 0,
}: {
  items: NavItem[];
  pathname: string;
  search: URLSearchParams;
  unread?: number;
}) {
  return (
    <ul>
      {items.map((item) => {
        const active = itemActive(item, pathname, search, items);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center rounded-lg px-3 py-2 text-sm ${
                active ? "bg-cyan/10 font-medium text-cyan" : "text-ink hover:bg-paper"
              }`}
            >
              {item.label}
              {item.href === "/alerts" && unread > 0 && (
                <span className="ml-auto rounded-full bg-stop px-1.5 font-mono text-[11px] font-semibold leading-5 text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** White top bar grouped by data source, a sub-menu row for the current group, drawer below 1024px. */
export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only z-[60] rounded-lg bg-cyan px-3 py-2 text-sm text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Bỏ qua điều hướng
      </a>
      <Suspense fallback={<div className="h-14 border-b border-rule bg-sheet" />}>
        <Navigation />
      </Suspense>
      <main id="main" tabIndex={-1} className="mx-auto max-w-[1440px] px-4 py-6 focus:outline-none lg:px-6">
        {children}
      </main>
    </div>
  );
}
