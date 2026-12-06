import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { SIGN_IN_CREDIT, SIGN_IN_PHOTO } from "./sign-in.ts";

test("the sign-in credit is the attribution row for the photo it shows", () => {
  const attribution = readFileSync(new URL("../../public/plant/ATTRIBUTION.md", import.meta.url), "utf8");
  const row = attribution.split("\n").find((line) => line.includes(`\`${SIGN_IN_PHOTO.file}\``));
  assert.ok(row, "ATTRIBUTION.md lists the photo");
  assert.ok(row.includes(SIGN_IN_PHOTO.author));
  assert.ok(row.includes(SIGN_IN_PHOTO.licence));
  assert.ok(row.includes(SIGN_IN_PHOTO.what));
  assert.ok(row.includes(SIGN_IN_PHOTO.source));
  assert.ok(SIGN_IN_CREDIT.includes(SIGN_IN_PHOTO.licence));
});

test("the photo is in the app's own folder, not fetched from anywhere", () => {
  assert.ok(SIGN_IN_PHOTO.src.startsWith("/"));
  assert.ok(existsSync(new URL(`../../public${SIGN_IN_PHOTO.src}`, import.meta.url)));
});
