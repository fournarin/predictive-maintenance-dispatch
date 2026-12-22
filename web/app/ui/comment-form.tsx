"use client";

import { MessageSquare } from "lucide-react";
import { useActionState } from "react";

import { type CommentState, addComment } from "@/app/work/actions";

// Here and not in `actions.ts`: a `"use server"` file may only export async functions.
const NOTHING_SENT: CommentState = { error: null, sent: 0 };

/**
 * One line on a job (ADR-153). Nobody can change a comment once it is sent, so
 * the button says so; a correction is a new line. The text box is keyed on the
 * count sent, which clears it after a comment goes through and keeps it after
 * a refusal.
 */
export function CommentForm({ workOrder, back }: { workOrder: string; back: string }) {
  const [state, action, pending] = useActionState(addComment, NOTHING_SENT);
  return (
    <form action={action} className="comment-form">
      <input type="hidden" name="ref" value={workOrder} />
      <input type="hidden" name="back" value={back} />
      {state.error !== null && (
        <p className="callout is-bad err" role="alert">
          {state.error}
        </p>
      )}
      <label htmlFor={`comment-${workOrder}`} className="muted">
        เขียนถึงคนที่ทำงานนี้ · ส่งแล้วแก้ไม่ได้
      </label>
      <textarea key={state.sent} id={`comment-${workOrder}`} name="text" rows={2} maxLength={1000} required />
      <button type="submit" className="btn" disabled={pending}>
        <MessageSquare size={20} aria-hidden />
        {pending ? "กำลังส่ง" : "ส่งความเห็น"}
      </button>
    </form>
  );
}
