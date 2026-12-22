/**
 * The edited file as a download (ADR-154), through this server (ADR-058). The
 * API checks it again and refuses an invalid one, so a file that does not load
 * never leaves as plant.yaml; this route passes the answer through.
 */
import type { NextRequest } from "next/server";

import { callApi } from "@/lib/api";
import { orUnreachable } from "@/lib/redirect";
import { sectionOf } from "@/lib/settings";

export function POST(
  request: NextRequest,
  context: { params: Promise<{ section: string }> },
): Promise<Response> {
  return orUnreachable(async () => {
    const one = sectionOf((await context.params).section);
    if (!one) return new Response("not found", { status: 404 });
    const form = await request.formData();
    const response = await callApi(`/settings/${one.file}/revision`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text: String(form.get("text") ?? ""),
        base_sha256: String(form.get("base_sha256") ?? ""),
      }),
    });
    if (!response.ok) {
      return new Response(
        "ไฟล์ฉบับนี้ตรวจไม่ผ่าน จึงไม่ได้ให้ดาวน์โหลด กลับไปกดตรวจอีกครั้งเพื่อดูว่าผิดตรงไหน",
        { status: response.status, headers: { "content-type": "text/plain; charset=utf-8" } },
      );
    }
    return new Response(await response.text(), {
      status: 200,
      headers: {
        "content-type": "application/yaml; charset=utf-8",
        "content-disposition": response.headers.get("content-disposition") ?? `attachment; filename="${one.file}"`,
      },
    });
  });
}
