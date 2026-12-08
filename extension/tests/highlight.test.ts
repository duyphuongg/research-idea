import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, matches, matchingRules, metricValue } from '../lib/highlight';
import type { ListingStats, RuleSet } from '../lib/types';

const base: ListingStats = {
  listing_id: '1', title: 't', price: 20, currency: 'USD', views: 900, favorites: 40, age_days: 10,
  views_per_day: 90, d1_views: 50, d7_views: 400, d1_favorites: 3, d7_favorites: 20, tags: [],
  shop: { id: 1, name: 's', sold_count: 5000, sold_per_day_7d: 25, tracked: false },
  tracked: false, source: 'db', updated_at: null,
};

const rule = (over: Partial<RuleSet>): RuleSet => ({ id: 'r', name: 'R', color: '#f00', enabled: true, conditions: [], ...over });

describe('highlight', () => {
  it('reads shop metric from nested shop', () => {
    expect(metricValue(base, 'shop_sold_per_day_7d')).toBe(25);
    expect(metricValue({ ...base, shop: null }, 'shop_sold_per_day_7d')).toBeNull();
  });
  it('AND of conditions', () => {
    const r = rule({ conditions: [{ metric: 'age_days', op: '<', value: 30 }, { metric: 'views_per_day', op: '>', value: 30 }] });
    expect(matches(base, r)).toBe(true);
    expect(matches({ ...base, age_days: 40 }, r)).toBe(false);
  });
  it('null never matches, disabled and empty rules never match', () => {
    const r = rule({ conditions: [{ metric: 'd7_views', op: '>', value: 1 }] });
    expect(matches({ ...base, d7_views: null }, r)).toBe(false);
    expect(matches(base, { ...r, enabled: false })).toBe(false);
    expect(matches(base, rule({}))).toBe(false);
  });
  it('defaults', () => {
    expect(matchingRules(base, DEFAULT_RULES).map((r) => r.name)).toEqual(['Mới & nóng', 'Shop bán chạy']);
  });
});
