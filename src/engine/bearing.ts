/** When a reading went over its limit for good: three in a row, so that one knock does not count. */
export function firstOver(t: number[], y: number[], limit: number): number | null {
  for (let i = 0; i + 2 < y.length; i++) if (y[i]! > limit && y[i + 1]! > limit && y[i + 2]! > limit) return t[i]!;
  return null;
}
