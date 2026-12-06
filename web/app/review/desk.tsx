import type { ReactNode } from "react";

import "@/app/board/board.css";
import { DeskShell } from "@/app/ui/v3/desk";
import { PageHeader } from "@/app/ui/v3/parts";
import { OfflineWatch } from "@/app/ui/v2/offline";
import { SheetFocus } from "@/app/ui/v2/sheet-focus";
import { plantTime } from "@/lib/display";
import { type Account } from "@/lib/session";
import { currentRound } from "@/lib/work";
import "./review.css";

/**
 * The engineer's desk frame (ADR-146), inside the third-generation sidebar
 * (ADR-147), which holds the synthetic-data label, the role's navigation and
 * who is signed in. The page header is the v3 one every desk screen uses; the
 * review's own parts keep their rules and take the v3 palette and type through
 * the token bridge at the top of review.css (PLAN M7).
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
      <PageHeader title={title} sub={`เวลาโรงงาน ${plantTime(round.at, round.timezone)} น.`} />
      <div className="v2 bd rv">
        <OfflineWatch />
        <SheetFocus />
        <div className="app">{children}</div>
      </div>
    </DeskShell>
  );
}
