import { api, type IpLevel } from "@/lib/api";

/** IP labels for many texts (the check takes ≤ 50 texts per call). Labels only: nothing is hidden. */
export async function ipLevelsFor(texts: string[]): Promise<Map<string, IpLevel>> {
  const map = new Map<string, IpLevel>();
  for (let i = 0; i < texts.length; i += 50) {
    const chunk = texts.slice(i, i + 50);
    const { results } = await api.checkIp(chunk);
    results.forEach((r, j) => map.set(chunk[j], r.level));
  }
  return map;
}
