import type { HTMLAttributes } from "react";

/** White panel: 1px border, 8px radius, light shadow. */
export default function Card({
  padded = true,
  className = "",
  ...rest
}: HTMLAttributes<HTMLDivElement> & { padded?: boolean }) {
  return <div className={`rounded-lg border border-rule bg-sheet shadow-card ${padded ? "p-4" : ""} ${className}`} {...rest} />;
}
