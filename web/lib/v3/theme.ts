/** Which theme a reader chose. No cookie means the device's own setting (ADR-158). */
export const THEME_COOKIE = "pdm_theme";

export type Theme = "light" | "dark";

export function readTheme(value: string | undefined): Theme | undefined {
  return value === "light" || value === "dark" ? value : undefined;
}
