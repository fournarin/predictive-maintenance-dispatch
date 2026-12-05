import Link from "next/link";
import type { ReactNode } from "react";

import { signOut } from "@/app/actions";
import "@/app/board/board.css";
import { signalsAreSynthetic } from "@/app/ui/v2/frame";
import { OfflineWatch } from "@/app/ui/v2/offline";
import { SheetFocus } from "@/app/ui/v2/sheet-focus";
import { plantTime } from "@/lib/display";
import { tabsFor } from "@/lib/screens";
import { ROLE_NAMES, type Account } from "@/lib/session";
import { currentRound } from "@/lib/work";
import "./review.css";

/**
 * The engineer's desk frame in the second-generation look (ADR-146): the
 * synthetic banner, then the board's header - what this is, the role's tabs,
 * the plant's clock and who is signed in. The header's rules are the board's
 * (`board.css`, scoped `.v2.bd`), so the two desk screens cannot drift apart.
 */
export async function Desk({
  account,
  current,
  title,
  children,
}: {
  account: Account;
  current: string;
  title: string;
  children: ReactNode;
}) {
  const round = await currentRound();
  return (
    <div className="v2 bd rv">
      <OfflineWatch />
      <SheetFocus />
      {signalsAreSynthetic() && (
        <div className="synthetic" role="note">
          <span>
            <b>ข้อมูลจำลอง</b> · ไม่ใช่สัญญาณจริง
          </span>
        </div>
      )}
      <div className="app">
        <header className="bhdr">
          <div className="ttl">
            <h1>{title}</h1>
          </div>
          <nav aria-label="หน้าหลัก">
            {tabsFor(account.role).map((tab) => (
              <Link key={tab.href} href={tab.href} aria-current={tab.href === current ? "page" : undefined}>
                {tab.label}
              </Link>
            ))}
          </nav>
          <span className="sp" />
          <div className="clk" role="group" aria-label="เวลาโรงงาน">
            <b>{plantTime(round.at, round.timezone)}</b>
          </div>
          <div className="me">
            <span>
              {account.display_name}
              <small>{ROLE_NAMES[account.role]}</small>
            </span>
            <form action={signOut}>
              <button type="submit" className="b">
                ออก
              </button>
            </form>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
