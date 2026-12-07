/**
 * One settings file, downloaded through this server (ADR-058: the browser talks
 * only to this origin). The API decides who may read it and logs the read; this
 * route passes the bytes and the attachment header through and decides nothing.
 */
import type { NextRequest } from "next/server";

import { callApi } from "@/lib/api";
import { orUnreachable } from "@/lib/redirect";
import { sectionOf } from "@/lib/settings";

export function GET(
  _request: NextRequest,
  context: { params: Promise<{ section: string }> },
): Promise<Response> {
  return orUnreachable(async () => {
    const one = sectionOf((await context.params).section);
    if (!one) return new Response("not found", { status: 404 });
    const response = await callApi(`/settings/${one.file}`);
    const headers: Record<string, string> = {
      "content-type": response.headers.get("content-type") ?? "text/plain; charset=utf-8",
    };
    // Only the file itself is an attachment: an expired session's error is not saved as plant.yaml.
    if (response.ok) {
      headers["content-disposition"] = response.headers.get("content-disposition") ?? `attachment; filename="${one.file}"`;
    }
    return new Response(await response.text(), { status: response.status, headers });
  });
}
