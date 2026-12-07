/**
 * `Promise.all` over a list, with at most `limit` calls in flight. The board
 * reads one ticket per order; at the scale fixture's 150 orders, firing them
 * all at once exhausted the API's database pool (four connections,
 * `pdm.platform.db.make_pool`) and every request after it waited out the
 * pool's timeout (PLAN 7.2, found by measure/scale.spec.ts). Order is kept.
 */
export async function mapLimit<T, R>(items: readonly T[], limit: number, call: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await call(items[index]!);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

/** The API's database pool size (`make_pool(max_size=4)`): more requests at once only queue there. */
export const API_PARALLEL = 4;
