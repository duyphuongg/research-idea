import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  findCards, listingIdFromUrl, listingImageUrls, listingShopName, pageKind, readBadges, shopIdFromPage, shopNameFromUrl,
} from '../lib/etsy-dom';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', `${name}.html`), 'utf8');
const load = (name: string) => {
  document.open();
  document.write(fixture(name));
  document.close();
};

describe('urls', () => {
  it('page kind and ids', () => {
    expect(pageKind('https://www.etsy.com/listing/4603984426/have-you')).toBe('listing');
    expect(pageKind('https://www.etsy.com/vn/listing/4603984426/x')).toBe('listing');
    expect(pageKind('https://www.etsy.com/shop/FlaireAura?ref=x')).toBe('shop');
    expect(pageKind('https://www.etsy.com/search?q=nurse')).toBe('other');
    expect(listingIdFromUrl('https://www.etsy.com/listing/4603984426/x?y=1')).toBe('4603984426');
    expect(listingIdFromUrl('https://www.etsy.com/search')).toBeNull();
    expect(shopNameFromUrl('https://www.etsy.com/shop/FlaireAura?ref=x')).toBe('FlaireAura');
  });
  it('shopNameFromUrl returns null on malformed percent-encoding instead of throwing', () => {
    expect(shopNameFromUrl('https://www.etsy.com/shop/%E0%A4%A')).toBeNull();
  });
});

describe('search page', () => {
  beforeEach(() => load('search'));
  it('finds one card per listing with an info mount', () => {
    const cards = findCards(document);
    expect(cards.map((c) => c.id)).toEqual(['1850094788', '4603984426', '4398499238']);
    for (const c of cards) expect(c.mount.classList.contains('v2-listing-card__info')).toBe(true);
  });
  it('reads badges', () => {
    const [plain, popular, best] = findCards(document);
    expect(readBadges(plain!.el).bestseller).toBe(false);
    expect(readBadges(popular!.el).popularNow).toBe(true);
    expect(readBadges(best!.el).bestseller).toBe(true);
  });
});

describe('listing page', () => {
  beforeEach(() => load('listing'));
  it('images and shop name', () => {
    const urls = listingImageUrls(document);
    expect(urls.length).toBeGreaterThan(0);
    expect(new Set(urls).size).toBe(urls.length);
    for (const u of urls) expect(u.startsWith('https://i.etsystatic.com/')).toBe(true);
    expect(listingShopName(document)).toBe('FlaireAura');
  });
});

describe('shop page', () => {
  beforeEach(() => load('shop'));
  it('shop id and cards', () => {
    expect(shopIdFromPage(document)).toBe('56479756');
    expect(findCards(document).length).toBe(2);
  });
});
