"use client";

import Link from "next/link";

/**
 * The control room when it cannot be drawn. The reader is the shift lead, so
 * unlike the page for everybody (app/error.tsx) it does not send them to one:
 * it says how to find out whether the last press went through (ADR-158).
 */
export default function OverviewError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="v3 v3-down">
      <section role="alert">
        <h1>ติดต่อระบบไม่ได้</h1>
        <p>ยังเปิดภาพรวมไม่ได้ งานที่ส่งให้ช่างไปแล้วไม่หาย ช่างทำต่อได้จากมือถือ</p>
        <p>ถ้าเพิ่งกดส่งงานหรือพักงาน เปิดใบงานดูก่อนกดซ้ำ ระหว่างนี้รับแจ้งเสียทางวิทยุหรือกระดานเหมือนตอนไม่มีระบบ</p>
        <div>
          <button type="button" className="btn primary" onClick={reset}>
            ลองใหม่
          </button>
          <Link className="btn" href="/board">
            เปิดใบงาน
          </Link>
        </div>
      </section>
    </main>
  );
}
