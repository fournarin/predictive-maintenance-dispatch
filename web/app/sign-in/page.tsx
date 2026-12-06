import { WifiOff } from "lucide-react";
import { redirect } from "next/navigation";

import { SignInForm } from "@/app/sign-in/sign-in-form";
import { Mark } from "@/app/ui/v3/mark";
import { ApiUnreachable, UNREACHABLE } from "@/lib/api";
import { currentAccount } from "@/lib/session";
import { SIGN_IN_CREDIT, SIGN_IN_PHOTO } from "@/lib/v3/sign-in";
import "./sign-in.css";

/**
 * The only screen a visitor without a session reaches (SIGN-IN.md).
 *
 * ADR-024 refuses a mode with authentication turned off, "not even for a demo",
 * so there is no way past this page and no guest view behind it: no sign-up,
 * no "remember me", no SSO buttons, no password reset (accounts are issued by
 * a shift lead or an engineer). The three chips each name something the system
 * does; none claims what it cannot back.
 */
export default async function SignInPage() {
  // The form is shown even when the API cannot be asked who this is: it is the
  // one page that must never become an error page, and it says why signing in
  // will not work yet rather than leaving a blank screen.
  let unreachable = false;
  try {
    if ((await currentAccount()) !== null) {
      redirect("/");
    }
  } catch (error) {
    if (!(error instanceof ApiUnreachable)) {
      throw error;
    }
    unreachable = true;
  }

  return (
    <div className="v3 si3">
      <div className="si3-bg" aria-hidden="true" style={{ backgroundImage: `url(${SIGN_IN_PHOTO.src})` }} />
      <section className="si3-left" aria-labelledby="si3-name">
        <p className="si3-brand" id="si3-name">
          <Mark size={30} dark />
          แจ้งซ่อมล่วงหน้า
        </p>
        <p className="si3-kicker">ระบบงานซ่อมบำรุงของสายการผลิต</p>
        <p className="si3-head">รู้ก่อนเครื่องหยุด ส่งงานให้ช่างที่ว่าง พร้อมขั้นตอนจากคู่มือ</p>
        <ul className="si3-chips">
          <li>ทุกขั้นตอนอ้างอิงหน้าคู่มือ</li>
          <li>หัวหน้ากะยืนยันก่อนส่งงาน</li>
          <li>วิศวกรอนุมัติทุก playbook</li>
        </ul>
      </section>
      <main className="si3-card">
        <h1>เข้าสู่ระบบ</h1>
        <p className="si3-sub">ใช้ชื่อผู้ใช้และรหัสผ่านที่หัวหน้าหรือวิศวกรให้ไว้</p>
        {unreachable && (
          <div className="si3-alert" role="alert">
            <WifiOff size={20} aria-hidden />
            <div>{UNREACHABLE} ระบบอาจกำลังเริ่มใหม่ รอสักครู่แล้วลองอีกครั้ง</div>
          </div>
        )}
        <SignInForm />
        <p className="si3-help">ลืมรหัสผ่าน ติดต่อหัวหน้ากะหรือวิศวกรของสายการผลิต</p>
        <p className="si3-sim">ข้อมูลจำลอง · ไม่ใช่สัญญาณจากโรงงาน</p>
      </main>
      <footer className="si3-credit">{SIGN_IN_CREDIT}</footer>
    </div>
  );
}
