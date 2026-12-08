// Every Etsy DOM selector lives here. Readers return null/empty on failure and never throw.

export type PageKind = 'listing' | 'shop' | 'other';

const LOCALE = '(?:/[a-z]{2}(?:-[a-z]{2})?)?';
const LISTING_RE = new RegExp(`^${LOCALE}/listing/(\\d+)`);
const SHOP_RE = new RegExp(`^${LOCALE}/shop/([^/?#]+)`);

function path(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

export function pageKind(url: string): PageKind {
  const p = path(url);
  if (LISTING_RE.test(p)) return 'listing';
  if (SHOP_RE.test(p)) return 'shop';
  return 'other';
}

export function listingIdFromUrl(url: string): string | null {
  return LISTING_RE.exec(path(url))?.[1] ?? null;
}

export function shopNameFromUrl(url: string): string | null {
  const m = SHOP_RE.exec(path(url));
  if (!m?.[1]) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

export interface Card { id: string; el: HTMLElement; mount: HTMLElement }

export function findCards(root: ParentNode): Card[] {
  const out: Card[] = [];
  root.querySelectorAll<HTMLElement>('div.v2-listing-card[data-listing-id]').forEach((el) => {
    const id = el.dataset.listingId ?? '';
    if (!/^\d+$/.test(id)) return;
    const mount = el.querySelector<HTMLElement>('.v2-listing-card__info') ?? el;
    out.push({ id, el, mount });
  });
  return out;
}

export interface Badges { bestseller: boolean; popularNow: boolean; etsyPick: boolean; freeShipping: boolean }

export function readBadges(el: Element): Badges {
  const t = (el.textContent ?? '').toLowerCase().replace(/\s+/g, ' ');
  return {
    bestseller: t.includes('bestseller'),
    popularNow: t.includes('popular now'),
    etsyPick: /etsy[’']s pick/.test(t),
    freeShipping: t.includes('free shipping'),
  };
}

export function listingImageUrls(doc: Document): string[] {
  const urls = [...doc.querySelectorAll('li[data-palette-listing-image] img[data-src-zoom-image]')]
    .map((img) => img.getAttribute('data-src-zoom-image'))
    .filter((u): u is string => !!u);
  return [...new Set(urls)];
}

export function listingShopName(doc: Document): string | null {
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(s.textContent ?? '');
      if (data?.['@type'] === 'Product' && typeof data.brand?.name === 'string') return data.brand.name;
    } catch {
      // ignore malformed JSON-LD
    }
  }
  const a = doc.querySelector<HTMLAnchorElement>('#listing-page-cart a[href*="/shop/"]');
  return a ? shopNameFromUrl(new URL(a.getAttribute('href') ?? '', 'https://www.etsy.com').href) : null;
}

export function shopIdFromPage(doc: Document): string | null {
  const id = doc.querySelector('[data-shop-id]')?.getAttribute('data-shop-id') ?? null;
  return id && /^\d+$/.test(id) ? id : null;
}
