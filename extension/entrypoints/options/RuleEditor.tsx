import { METRIC_LABELS } from '@/lib/highlight';
import type { Condition, Metric, RuleSet } from '@/lib/types';

const METRICS = Object.keys(METRIC_LABELS) as Metric[];

export function RuleEditor({ rules, onChange }: { rules: RuleSet[]; onChange: (r: RuleSet[]) => void }) {
  const update = (i: number, patch: Partial<RuleSet>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const updateCond = (i: number, k: number, patch: Partial<Condition>) =>
    update(i, { conditions: (rules[i]?.conditions ?? []).map((c, j) => (j === k ? { ...c, ...patch } : c)) });

  return (
    <div>
      {rules.map((r, i) => (
        <div className="rule" key={r.id}>
          <div className="cond">
            <input type="checkbox" checked={r.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} />
            <input type="text" value={r.name} onChange={(e) => update(i, { name: e.target.value })} style={{ width: 160 }} />
            <input type="color" value={r.color} onChange={(e) => update(i, { color: e.target.value })} />
            <button onClick={() => onChange(rules.filter((_, j) => j !== i))}>Xoá</button>
          </div>
          {r.conditions.map((c, k) => (
            <div className="cond" key={k}>
              <select value={c.metric} onChange={(e) => updateCond(i, k, { metric: e.target.value as Metric })}>
                {METRICS.map((m) => <option key={m} value={m}>{METRIC_LABELS[m]}</option>)}
              </select>
              <select value={c.op} onChange={(e) => updateCond(i, k, { op: e.target.value as '>' | '<' })}>
                <option value=">">&gt;</option><option value="<">&lt;</option>
              </select>
              <input type="number" value={c.value} onChange={(e) => updateCond(i, k, { value: Number(e.target.value) || 0 })} style={{ width: 90 }} />
              <button onClick={() => update(i, { conditions: r.conditions.filter((_, j) => j !== k) })}>−</button>
            </div>
          ))}
          <button onClick={() => update(i, { conditions: [...r.conditions, { metric: 'views_per_day', op: '>', value: 10 }] })}>+ Điều kiện</button>
        </div>
      ))}
      <button onClick={() => onChange([...rules, { id: crypto.randomUUID(), name: 'Bộ mới', color: '#7048e8', enabled: true, conditions: [] }])}>+ Bộ highlight</button>
    </div>
  );
}
