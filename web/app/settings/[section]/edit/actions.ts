"use server";

import { callApi } from "@/lib/api";
import { type DraftCheck, sectionOf } from "@/lib/settings";

export type DraftState = {
  text: string;
  base: string;
  checked: DraftCheck | null;
  error: string | null;
};

/**
 * Runs the system's own loader on the edited text (ADR-154). The API copies
 * the config directory to scratch space for this; nothing the plant runs on is
 * written, so this action changes nothing but what the screen shows.
 */
export async function checkDraft(previous: DraftState, form: FormData): Promise<DraftState> {
  const text = String(form.get("text") ?? "");
  const base = String(form.get("base_sha256") ?? previous.base);
  const one = sectionOf(String(form.get("section") ?? ""));
  if (!one) return { text, base, checked: null, error: "ไม่รู้จักไฟล์นี้" };
  const response = await callApi(`/settings/${one.file}/check`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, base_sha256: base }),
  });
  if (response.status === 403) {
    return { text, base, checked: null, error: "บัญชีนี้ตรวจไฟล์ตั้งค่าไม่ได้" };
  }
  if (response.status === 422) {
    return { text, base, checked: null, error: "ไฟล์ยาวเกินกว่าที่ตรวจได้ (256 KB)" };
  }
  if (!response.ok) {
    return { text, base, checked: null, error: `ตรวจไม่สำเร็จ (${response.status})` };
  }
  return { text, base, checked: (await response.json()) as DraftCheck, error: null };
}
