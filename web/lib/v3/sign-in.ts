/**
 * The sign-in background (SIGN-IN.md): a real welding robot, served from the
 * app's own folder (PLAN 7.4), and the credit its licence requires. The credit
 * is the row for this file in `public/plant/ATTRIBUTION.md`; sign-in.test.ts
 * fails if the two drift apart.
 */
export const SIGN_IN_PHOTO = {
  file: "fanuc-welding-robot.jpg",
  src: "/plant/fanuc-welding-robot.jpg",
  what: "FANUC arc-welding robot",
  author: "Phasmatisnox",
  licence: "CC BY 3.0",
  source: "Wikimedia Commons",
} as const;

export const SIGN_IN_CREDIT = `ภาพตัวอย่าง: ${SIGN_IN_PHOTO.what} · ${SIGN_IN_PHOTO.author} · ${SIGN_IN_PHOTO.licence} · ${SIGN_IN_PHOTO.source}`;
