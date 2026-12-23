/**
 * How the third-generation screens spell people and times (DESIGN-SYSTEM 7).
 * Pure functions, so they are tested as arithmetic; nothing here composes a
 * sentence the backend did not write (REQ-G-12).
 */

/**
 * Up to two letters for an avatar: the first letter of the first two words, or
 * the first two letters of a one-word name. Thai vowels and tone marks are
 * skipped - leading vowels as well as marks above and below - so "สมชาย ใจดี"
 * gives "สจ", never a floating mark or a lone vowel. No photos of people
 * (PLAN M2).
 */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = (word: string) => [...word].filter((ch) => !/[\u0E30-\u0E3A\u0E40-\u0E4E]/u.test(ch));
  if (words.length === 1) return letters(words[0]!).slice(0, 2).join("");
  return words
    .slice(0, 2)
    .map((word) => letters(word)[0] ?? "")
    .join("");
}

function parts(iso: string, timezone: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date(iso));
}

/** Whether a moment is on the plant's today. */
export const sameDay = (iso: string, now: Date, timezone: string): boolean => parts(iso, timezone) === parts(now.toISOString(), timezone);

/**
 * "14:41" for a moment today in the plant's zone, "5 ธ.ค. 14:32" for any other
 * day (DESIGN-SYSTEM 7, REQ-G-03). `now` comes from the server, never the device.
 */
export function when(iso: string, timezone: string, now: Date): string {
  const time = new Intl.DateTimeFormat("th-TH", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
  if (parts(iso, timezone) === parts(now.toISOString(), timezone)) return time;
  const day = new Intl.DateTimeFormat("th-TH-u-ca-gregory", {
    timeZone: timezone,
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
  return `${day} ${time}`;
}

/** "12 นาทีที่แล้ว", for activity lists only; the absolute time goes in `title`. */
export function ago(iso: string, now: Date): string {
  const minutes = Math.round((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "เมื่อสักครู่";
  if (minutes < 60) return `${minutes} นาทีที่แล้ว`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ชม.ที่แล้ว`;
  return `${Math.floor(hours / 24)} วันที่แล้ว`;
}
