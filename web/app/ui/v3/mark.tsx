/**
 * The mark: the "F" the owner chose (DESIGN-SYSTEM 6, ADR-147). No background
 * tile. On a dark surface pass `dark` for the white and light-blue variant.
 */
export function Mark({ size = 24, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M6 4H27L24.5 9.5H12.5V28H6Z" fill={dark ? "#FFFFFF" : "var(--ink)"} />
      <path d="M14 13.5H23L20.6 19H14Z" fill={dark ? "#AAB2B9" : "var(--steel-line)"} />
    </svg>
  );
}
