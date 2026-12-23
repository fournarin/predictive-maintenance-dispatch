import { callApi } from "@/lib/api";

/**
 * Is the system answering, for a page that is already open (ADR-158).
 *
 * A desk screen redraws itself every minute. Redrawn while the API is down it
 * would swap a picture that is one minute old for an error page, so it asks here
 * first and keeps what it has.
 */
export async function GET(): Promise<Response> {
  try {
    const answer = await callApi("/health");
    return new Response(null, { status: answer.ok ? 204 : 503 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
