/** Thin progress bar for 0..1 scores (score, demand, momentum…). `—` when there is no value. */
const WIDTH = { sm: "w-16", md: "w-24" };

export default function Meter({
  value,
  size = "md",
  label,
  className = "",
}: {
  value: number | null;
  size?: "sm" | "md";
  label?: string;
  className?: string;
}) {
  if (value === null || Number.isNaN(value)) {
    return <span className={`font-mono text-ink-2 ${className}`}>—</span>;
  }
  const v = Math.min(Math.max(value, 0), 1);
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span
        role="img"
        aria-label={`${label ? `${label}: ` : ""}${Math.round(v * 100)}/100`}
        className={`relative h-1.5 shrink-0 overflow-hidden rounded-full bg-rule ${WIDTH[size]}`}
      >
        <span className="absolute inset-y-0 left-0 rounded-full bg-cyan" style={{ width: `${v * 100}%` }} />
      </span>
      {label !== undefined && <span className="font-mono text-xs font-medium text-ink">{label}</span>}
    </span>
  );
}
