/** App navigation: source groups in the top bar, personal pages as icons on the right. */
export type NavItem = { href: string; label: string };
export type NavGroup = { key: string; label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    key: "etsy",
    label: "Etsy",
    items: [
      { href: "/signals", label: "Mẫu đang lên" },
      { href: "/products", label: "Bán chạy" },
      { href: "/shops", label: "Shop Etsy" },
      { href: "/topics", label: "Ngách mới nổi" },
      { href: "/tools", label: "Công cụ tag" },
    ],
  },
  { key: "pinterest", label: "Pinterest", items: [{ href: "/pinterest", label: "Từ khoá trên Pinterest" }] },
  { key: "shopify", label: "Shopify", items: [{ href: "/competitors", label: "Đối thủ Shopify" }] },
  {
    key: "keywords",
    label: "Từ khoá",
    items: [
      { href: "/trends", label: "Từ khoá đang lên" },
      { href: "/trends?source=google_suggest", label: "Google" },
    ],
  },
  {
    key: "research",
    label: "Nghiên cứu",
    items: [
      { href: "/niche", label: "Phân tích ngách" },
      { href: "/calendar", label: "Lịch mùa vụ" },
    ],
  },
];

/** Personal pages: icons in the desktop bar, a list at the top of the phone drawer. */
export const ACCOUNT_ITEMS: NavItem[] = [
  { href: "/", label: "Tổng quan" },
  { href: "/alerts", label: "Tin mới" },
  { href: "/work", label: "Việc của tôi" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/settings", label: "Cài đặt" },
];

function split(href: string): { path: string; query: URLSearchParams } {
  const [path, query = ""] = href.split("?");
  return { path, query: new URLSearchParams(query) };
}

function pathMatches(path: string, pathname: string): boolean {
  if (path === "/") return pathname === "/";
  return pathname === path || pathname.startsWith(`${path}/`);
}

function queryMatches(query: URLSearchParams, search: URLSearchParams): boolean {
  for (const [key, value] of query) if (search.get(key) !== value) return false;
  return true;
}

/**
 * An item is active when its path matches (detail pages count) and its query, if any, matches. An item without a
 * query yields to a sibling on the same path whose query matches (`/trends?source=google_suggest` → "Google").
 */
export function itemActive(item: NavItem, pathname: string, search: URLSearchParams, siblings: NavItem[] = []): boolean {
  const { path, query } = split(item.href);
  if (!pathMatches(path, pathname)) return false;
  if ([...query].length > 0) return queryMatches(query, search);
  return !siblings.some((s) => {
    const other = split(s.href);
    return s !== item && other.path === path && [...other.query].length > 0 && queryMatches(other.query, search);
  });
}

export function activeGroup(pathname: string, search: URLSearchParams): NavGroup | null {
  return NAV_GROUPS.find((g) => g.items.some((i) => itemActive(i, pathname, search, g.items))) ?? null;
}
