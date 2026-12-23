/**
 * The shift lead undoes a send nobody has started (ADR-160). The job is a
 * question again, with the same people proposed, and it is the one opened.
 */
import type { NextRequest } from "next/server";

import { callApi } from "@/lib/api";
import { orUnreachable, seeOther } from "@/lib/redirect";

export function POST(request: NextRequest): Promise<Response> {
  return orUnreachable(() => handle(request));
}

async function handle(request: NextRequest): Promise<Response> {
  const form = await request.formData();
  const ref = String(form.get("ref") ?? "");
  if (ref === "") {
    return seeOther(`/overview?error=${encodeURIComponent("ไม่รู้ว่าจะเรียกงานไหนกลับ")}`);
  }
  const response = await callApi(`/dispatch/sent/${encodeURIComponent(ref)}/take-back`, { method: "POST" });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { detail?: unknown };
    const detail = typeof body.detail === "string" ? body.detail : `ระบบตอบกลับ ${response.status}`;
    return seeOther(`/overview?error=${encodeURIComponent(detail)}`);
  }
  return seeOther(`/overview?wo=${encodeURIComponent(ref)}&back=${encodeURIComponent(ref)}`);
}
