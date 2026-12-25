import type { Visit } from "../engine/plan";

/**
 * A job in a link. The plant is the same for everyone who opens the shift at
 * the same minute, so the phone works out the rest by itself.
 */
export type Job = { id: string; opened: number; ahead: number; who: string; start: number };

export const linkTo = (v: Visit, opened: number, ahead: number) => {
  const u = new URL(location.href);
  u.search = "";
  u.hash = `job=${[v.id, opened.toString(36), Math.round(ahead).toString(36), v.who, v.start.toString(36)].join("~")}`;
  return u.href;
};

export function jobIn(hash: string): Job | null {
  const m = /^#job=([\d-]+)~([\da-z]+)~(-?[\da-z]+)~([a-z]+)~([\da-z]+)$/.exec(hash);
  if (!m) return null;
  const [opened, ahead, start] = [m[2]!, m[3]!, m[5]!].map((x) => parseInt(x, 36)) as [number, number, number];
  return { id: m[1]!, opened, ahead, who: m[4]!, start };
}
