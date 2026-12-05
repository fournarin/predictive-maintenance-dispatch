import type { ReactNode } from "react";

import "@/app/board/board.css";
import { DeskShell } from "@/app/ui/v3/desk";
import { OfflineWatch } from "@/app/ui/v2/offline";
import { SheetFocus } from "@/app/ui/v2/sheet-focus";
import { plantTime } from "@/lib/display";
import { type Account } from "@/lib/session";
import { currentRound } from "@/lib/work";
import "./review.css";

/**
 * The engineer's desk frame (ADR-146), inside the third-generation sidebar
 * (ADR-147), which now holds the synthetic-data label, the role's navigation
 * and who is signed in. Left here: what this is and the plant's clock. The header's rules are the board's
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
    <DeskShell account={account} current={current}>
    <div className="v2 bd rv">
      <OfflineWatch />
      <SheetFocus />
      <div className="app">
        {/* Navigation, the synthetic-data label and who is signed in moved to the sidebar (ADR-147). */}
        <header className="bhdr">
          <div className="ttl">
            <h1>{title}</h1>
          </div>
          <span className="sp" />
          <div className="clk" role="group" aria-label="เวลาโรงงาน">
            <b>{plantTime(round.at, round.timezone)}</b>
          </div>
        </header>
        {children}
      </div>
    </div>
    </DeskShell>
  );
}
