import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

/* Every text pair the screens use, measured from tokens.css (REQ-G-07, ADR-158). */
const css = readFileSync(new URL("../../app/ui/v3/tokens.css", import.meta.url), "utf8");

function block(opening: string): Record<string, string> {
  const start = css.indexOf(opening);
  assert.ok(start >= 0, `${opening} is in tokens.css`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((one) => [one[1]!, one[2]!]));
}

const light = block(".v3 {");
const dark = { ...light, ...block('html[data-theme="dark"] .v3 {') };
const device = { ...light, ...block("html:not([data-theme]) .v3 {") };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function ratio(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

const SURFACES = ["--bg-surface", "--bg-page", "--bg-subtle", "--bg-selected"];
const PAIRS: [string, string, number][] = [
  ...["--ink", "--ink-2", "--ink-3"].flatMap((ink) => SURFACES.map((bg): [string, string, number] => [ink, bg, 7])),
  ["--ink-4", "--bg-surface", 4.5],
  ["--ink-4", "--bg-page", 4.5],
  ["--on-primary", "--primary", 7],
  ["--on-busy", "--busy", 7],
  ["--bg-surface", "--ink", 7],
  ["--ink", "--primary-tint", 7],
  ...["--danger", "--warn", "--ok", "--pm", "--sim"].map((ink): [string, string, number] => [ink, `${ink}-tint`, 7]),
  ...["--danger", "--warn", "--ok"].map((ink): [string, string, number] => [ink, "--bg-surface", 7]),
  // Edges and marks that carry meaning on their own (WCAG 1.4.11).
  ...["--line-strong", "--danger-mark", "--ok-mark", "--steel-line"].map((mark): [string, string, number] => [mark, "--bg-surface", 3]),
];

for (const [name, set] of [["light", light], ["dark", dark]] as const) {
  test(`every ${name} text pair meets its contrast`, () => {
    const short = PAIRS.map(([ink, bg, least]) => ({ pair: `${ink} on ${bg}`, got: ratio(set[ink]!, set[bg]!), least })).filter((one) => !(one.got >= one.least));
    assert.deepEqual(short, []);
  });
}

test("the dark a reader chose and the dark a device asks for are one set", () => {
  assert.deepEqual(device, dark);
});
