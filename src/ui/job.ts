import { CREW } from "../engine/plant";
import type { Visit } from "../engine/plan";

/**
 * A job in a link. The plant is the same for everyone who opens the shift at
 * the same minute, so the phone works out the rest by itself. The plant's clock
 * travels as a distance from UTC, so a phone set to another country still agrees.
 */
export type Job = { id: string; opened: number; ahead: number; who: string; start: number };

const zone = () => new Date().getTimezoneOffset();

export const linkTo = (v: Visit, opened: number, ahead: number) => {
  const u = new URL(location.href);
  u.search = "";
  u.hash = `job=${[v.id, opened.toString(36), Math.round(ahead - zone()).toString(36), v.who, v.start.toString(36)].join("~")}`;
  return u.href;
};

export function jobIn(hash: string): Job | null {
  const m = /^#job=([\d-]+)~([\da-z]+)~(-?[\da-z]+)~([a-z0-9]+)~([\da-z]+)$/.exec(hash);
  if (!m || !CREW.some((c) => c.id === m[4])) return null;
  const [opened, ahead, start] = [m[2]!, m[3]!, m[5]!].map((x) => parseInt(x, 36)) as [number, number, number];
  return { id: m[1]!, opened, ahead: ahead + zone(), who: m[4]!, start };
}
