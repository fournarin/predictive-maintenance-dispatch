/**
 * Whether the signals behind these screens are invented (REQ-G-11, ADR-133
 * item 6): anything but `replay` - a plant's own recorded readings - is
 * synthetic or no signal at all. The same rule as `signalsAreSynthetic` in
 * app/ui/v2/frame.tsx, kept here so v3 screens do not import the v2 frame and
 * its stylesheet; the v2 copy goes when the last v2 screen does (PLAN M10).
 */
export function signalsAreSynthetic(): boolean {
  return (process.env.SIGNAL_SOURCE ?? "").trim().toLowerCase() !== "replay";
}
