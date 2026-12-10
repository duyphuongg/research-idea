# UI refresh round 1 (top navigation + design system) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dark sidebar with a podtrends-style white top bar grouped by source, and restyle the shared
tokens/primitives (Inter, light gray background, blue accent) so every page looks new without page-layout changes.

**Architecture:** Token names in `app/globals.css` stay and get new values, so ~700 class usages restyle for free.
`components/ui/AppShell.tsx` is rewritten around a pure nav model (`lib/nav.ts`: groups + active-group logic).
A few primitives get new markup (Meter, SourceStatus, PageHeader, Tabs, Button). Pinterest moves to `/pinterest`.

**Tech Stack:** Next.js 16 / React 19 / Tailwind 4 (`@theme` tokens), `next/font/google`.

## Global Constraints
- All UI copy Vietnamese; code/comments English. Missing data shows `—`.
- Never run `next build` / `npm run build`; check with `npx tsc --noEmit -p .` and `npm run lint`, preview with the
  `preview-on-db-copy` skill (:3091).
- Colours: paper #f3f3f3, sheet #ffffff, ink #1f2328, ink-2 #6b7280, rule #e5e7eb, cyan(accent) #2563eb,
  go #16a34a, stop #dc2626, yellow #d97706, magenta #db2777.
- Font Inter (latin + vietnamese); IBM Plex Mono stays for `code`.
- Read `frontend/AGENTS.md` (this Next version differs from older ones).

---

### Task 1: Tokens and font

**Files:** Modify `frontend/app/globals.css`, `frontend/app/layout.tsx`

- [ ] Replace the `@theme` colour values with the table above; add `--color-accent: #2563eb;`;
  `--shadow-card: 0 1px 2px rgb(0 0 0 / 0.04);`.
- [ ] `@theme inline`: `--font-display`, `--font-sans`, `--font-mono` → `var(--font-inter), system-ui, -apple-system,
  "Segoe UI", sans-serif`. `font-wide` / `font-wider` utilities → `font-stretch: normal` (kept so old classes compile).
- [ ] Focus ring `outline: 2px solid var(--color-accent)`; drop the `.on-ink` rule; selection tint uses accent.
- [ ] `layout.tsx`: `import { IBM_Plex_Mono, Inter } from "next/font/google"`;
  `const inter = Inter({ subsets: ["latin", "vietnamese"], variable: "--font-inter", display: "swap" })`; drop
  Archivo and Be_Vietnam_Pro; `<html className={`${inter.variable} ${plexMono.variable}`}>`.
- [ ] `npx tsc --noEmit -p .` → no errors.

### Task 2: Navigation model

**Files:** Create `frontend/lib/nav.ts`

**Interfaces — Produces:**
```ts
export type NavItem = { href: string; label: string };
export type NavGroup = { key: string; label: string; items: NavItem[] };
export const NAV_GROUPS: NavGroup[];          // Etsy, Pinterest, Shopify, Từ khoá, Nghiên cứu (spec table)
export const ACCOUNT_ITEMS: NavItem[];        // Tổng quan, Tin mới, Việc của tôi, Watchlist, Cài đặt (drawer)
export function itemActive(item: NavItem, pathname: string, search: URLSearchParams): boolean;
export function activeGroup(pathname: string, search: URLSearchParams): NavGroup | null;
```
- [ ] `itemActive`: split `item.href` into path + query. Path must equal `pathname` or be a prefix followed by `/`
  (`/` only matches exactly). If the item has a query, every key must match `search`; if it has none, it is active
  only when no sibling item in the same group with the same path matches by query (so `/trends?source=google_suggest`
  activates "Google", not "Từ khoá đang lên").
- [ ] `activeGroup`: first group with an active item, else `null`.

### Task 3: Primitives

**Files:** Modify `components/ui/{PageHeader,Card,Tabs,Button,Select,Checkbox}.tsx`; create
`components/ui/Meter.tsx`, `components/ui/SourceStatus.tsx`, `components/ui/FilterPanel.tsx`,
`components/ui/LogoMark.tsx`; delete `HalftoneMeter.tsx`, `PressStatus.tsx`, `RegistrationMark.tsx`; update
`components/ui/index.ts`.

**Interfaces — Produces:**
```ts
Meter({ value: number | null; size?: "sm" | "md"; label?: string; className?: string })   // bar, `—` for null
SourceStatus()                                                                             // dot button + popover
FilterPanel({ children }) ; FilterRow({ label: string; children })                         // label column + controls
LogoMark({ size?: number })
```
- [ ] PageHeader: `h1` → `text-xl font-semibold tracking-tight`; `meta` renders right-aligned
  (`md:text-right text-xs text-ink-2`) next to actions.
- [ ] Card: `rounded-lg border border-rule bg-sheet shadow-card`.
- [ ] Tabs: active `border-cyan text-cyan font-semibold`; count pill `rounded-full bg-paper px-1.5`.
- [ ] Button primary `bg-cyan text-white border-cyan hover:bg-cyan/90`; secondary `bg-sheet border-rule
  hover:bg-paper`.
- [ ] Meter: track `h-1.5 w-16 (sm) / w-24 (md) rounded-full bg-rule`, fill `bg-cyan` width `value*100%`,
  `role="img"` + `aria-label` like the old meter; optional label after it.
- [ ] SourceStatus: fetch `api.sourceHealth()`; button = 8px dot (`bg-go` / `bg-yellow`) + sr-only summary;
  popover (absolute, right-0, w-72, white card) lists enabled sources: name, short age, status mark; closes on
  Escape / outside click. Reuse `needsAttention` + `shortAgo` logic from the old PressStatus.
- [ ] Replace `HalftoneMeter` imports in `app/trends/page.tsx`, `app/trends/[id]/page.tsx`, `app/topics/page.tsx`,
  `components/WatchCard.tsx`, `app/design/page.tsx` with `Meter`.

### Task 4: AppShell

**Files:** Rewrite `components/ui/AppShell.tsx` (uses Task 2 + Task 3).
- [ ] Desktop (≥1024px): sticky white header 56px, border-bottom: LogoMark + "POD Trend Radar" (links `/`), group
  links (single-item groups link to their item; others link to their first item and are highlighted when active),
  right: Tin mới bell (unread badge, keeps the `alerts:read` listener), Việc của tôi, Watchlist, SourceStatus,
  Cài đặt — icon buttons with `aria-label` + `title`.
- [ ] Sub-menu row (white, border-bottom, 44px) only when `activeGroup` has >1 item: items with blue underline when
  active.
- [ ] Mobile: header with logo + Menu button; drawer (right side, white, 300px) lists account items, then each group
  label + items, then SourceStatus list; Escape/backdrop close; focus returns to the Menu button.
- [ ] `useSearchParams` needs a `Suspense` boundary: wrap the shell's nav in `<Suspense>`.
- [ ] Main: `mx-auto max-w-[1440px] px-4 py-6 lg:px-6`.
- [ ] Remove `NAV_ITEMS` export if unused (grep first).

### Task 5: Pinterest page + trends source param

**Files:** Create `app/pinterest/page.tsx`; modify `app/trends/page.tsx`.
- [ ] `/pinterest`: `PageHeader title="Từ khoá trên Pinterest"` + description + `<PinterestTrends />`.
- [ ] `/trends`: remove the view Tabs and the Pinterest branch; if `?view=pinterest` → `router.replace("/pinterest")`;
  initial `query.source` from `?source=`; when the source filter changes, keep the URL in sync
  (`router.replace` with `?source=`).
- [ ] Update `docs/HUONG-DAN.md` (menu description + Pinterest page path).

### Task 6: Design page, checks, deploy

- [ ] Update `app/design/page.tsx` sections that reference halftone / ink plates to the new primitives (Meter,
  FilterPanel example).
- [ ] `npx tsc --noEmit -p .`, `npm run lint` clean.
- [ ] Preview: screenshots 1440×900 and 390×844 of `/`, `/signals`, `/trends`, `/pinterest`, `/topics`,
  `/settings`; `scrollWidth == innerWidth`; Tab through the header; drawer Escape.
- [ ] One commit (spec + plan + code), push; check the VPS deploy log and `curl` `/pinterest` and `/` on :3737.
