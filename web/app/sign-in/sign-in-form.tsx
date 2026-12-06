"use client";

import { CircleAlert, Eye, EyeOff } from "lucide-react";
import { useActionState, useState } from "react";

import { signIn } from "@/app/sign-in/actions";
import { NOT_SIGNED_IN } from "@/app/sign-in/state";

/**
 * The form posts through a server action, so it signs in without JavaScript;
 * the show-password toggle is the one thing that needs it, and without it the
 * field simply stays hidden.
 */
export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, NOT_SIGNED_IN);
  const [shown, setShown] = useState(false);

  return (
    <form action={action} className="si3-form">
      {state.error !== null && (
        <div className="si3-alert" role="alert">
          <CircleAlert size={20} aria-hidden />
          <div>{state.error}</div>
        </div>
      )}

      <label className="si3-field" htmlFor="si3-user">
        ชื่อผู้ใช้
      </label>
      <div className="si3-input">
        <input id="si3-user" name="user" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" required />
      </div>

      <label className="si3-field" htmlFor="si3-password">
        รหัสผ่าน
      </label>
      <div className="si3-input">
        <input id="si3-password" name="password" type={shown ? "text" : "password"} autoComplete="current-password" required />
        <button
          type="button"
          className="si3-eye"
          aria-label="แสดงรหัสผ่าน"
          aria-pressed={shown}
          aria-controls="si3-password"
          onClick={() => setShown((now) => !now)}
        >
          {shown ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
        </button>
      </div>

      <button type="submit" className="si3-submit" disabled={pending}>
        {pending ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ →"}
      </button>
    </form>
  );
}
