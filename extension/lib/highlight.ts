import type { ListingStats, Metric, RuleSet } from './types';

export const METRIC_LABELS: Record<Metric, string> = {
  views_per_day: 'Views/ngày',
  favorites: 'Favorites',
  age_days: 'Tuổi (ngày)',
  d7_views: 'Δ views 7 ngày',
  d7_favorites: 'Δ favorites 7 ngày',
  shop_sold_per_day_7d: 'Shop bán/ngày (ước tính)',
};

export const DEFAULT_RULES: RuleSet[] = [
  {
    id: 'new-hot', name: 'Mới & nóng', color: '#e8590c', enabled: true,
    conditions: [{ metric: 'age_days', op: '<', value: 30 }, { metric: 'views_per_day', op: '>', value: 30 }],
  },
  {
    id: 'shop-hot', name: 'Shop bán chạy', color: '#2f9e44', enabled: true,
    conditions: [{ metric: 'shop_sold_per_day_7d', op: '>', value: 20 }],
  },
];

export function metricValue(l: ListingStats, m: Metric): number | null {
  if (m === 'shop_sold_per_day_7d') return l.shop?.sold_per_day_7d ?? null;
  return l[m];
}

export function matches(l: ListingStats, rule: RuleSet): boolean {
  if (!rule.enabled || rule.conditions.length === 0) return false;
  return rule.conditions.every((c) => {
    const v = metricValue(l, c.metric);
    if (v == null) return false;
    return c.op === '>' ? v > c.value : v < c.value;
  });
}

export function matchingRules(l: ListingStats, rules: RuleSet[]): RuleSet[] {
  return rules.filter((r) => matches(l, r));
}
