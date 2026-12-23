/**
 * The frame of every desk screen (ADR-147, DESIGN-SYSTEM 4.1): the sidebar on
 * the left and the page beside it, no top bar. Server-side, so the sidebar's
 * width is right on the first paint (the cookie is read here) and the
 * navigation is the signed-in role's own (lib/v3/nav.ts).
 */
import { ChevronLeft } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";

import { signOut } from "@/app/actions";
import { callApi } from "@/lib/api";
import { ROLE_NAMES, type Account } from "@/lib/session";
import { signalsAreSynthetic } from "@/lib/v3/env";
import { SIDEBAR_COOKIE, navFor } from "@/lib/v3/nav";
import { proposals } from "@/lib/work";

import { Sidebar, type SearchEntry, type SidebarState } from "./sidebar";

/** How many jobs wait for the shift lead; the badge on every page, not only the board's. */
async function waitingNow(role: Account["role"]): Promise<number> {
  if (role !== "supervisor") return 0;
  try {
    return (await proposals()).length;
  } catch {
    return 0;
  }
}

type Machine = { machine_id: string; model: string; line_id: string; seq: number; station_name: string | null };

/** The floor as config describes it, for the plant line and machine search; empty when it cannot be read. */
async function floor(): Promise<Machine[]> {
  try {
    const response = await callApi("/machines");
    return response.ok ? ((await response.json()) as Machine[]) : [];
  } catch {
    return [];
  }
}

export async function DeskShell({
  account,
  current,
  waiting,
  children,
}: {
  account: Account;
  current: string;
  /** Jobs waiting for a decision, when the page has already read them. */
  waiting?: number;
  children: ReactNode;
}) {
  const stored = (await cookies()).get(SIDEBAR_COOKIE)?.value;
  const initial: SidebarState = stored === "collapsed" || stored === "expanded" ? stored : "auto";
  const groups = navFor(account.role);
  const [machines, pending] = await Promise.all([floor(), waiting ?? waitingNow(account.role)]);
  const lines = new Set(machines.map((m) => m.line_id)).size;
  const stations = new Set(machines.map((m) => `${m.line_id}/${m.seq}`)).size;
  const search: SearchEntry[] = [
    ...groups.flatMap((group) => group.items.map((item) => ({ label: item.label, href: item.href }))),
    ...(groups.some((g) => g.items.some((i) => i.href === "/machines"))
      ? machines.map((m) => ({
          label: m.machine_id,
          hint: [m.model, m.station_name ?? `สถานี ${m.seq}`].join(" · "),
          href: `/machines/${encodeURIComponent(m.machine_id)}`,
        }))
      : []),
  ];
  return (
    <div className="v3 v3-desk">
      <Sidebar
        initial={initial}
        current={current}
        groups={groups}
        counts={{ "/board": pending }}
        plant={machines.length ? { name: `${lines} สายการผลิต · ${stations} สถานี`, detail: `${machines.length} เครื่องที่เฝ้าดู` } : null}
        person={{ name: account.display_name, role: ROLE_NAMES[account.role] }}
        synthetic={signalsAreSynthetic()}
        search={search}
        signOut={signOut}
      />
      <main className="v3-content">{children}</main>
    </div>
  );
}

/**
 * The header of a phone screen (DESIGN-SYSTEM 4.3): back, the title with the
 * order number in mono, and the synthetic-data label, which stays in the
 * header on phones (PLAN rule 9).
 */
export function PhoneHead({ back, title, end }: { back?: string | null; title: ReactNode; end?: ReactNode }) {
  return (
    <header className="v3-phonehead">
      {back && (
        <Link href={back} className="v3-iconbtn" aria-label="ย้อนกลับ">
          <ChevronLeft size={22} aria-hidden="true" />
        </Link>
      )}
      <h1>{title}</h1>
      {end}
      {signalsAreSynthetic() && (
        <span className="v3-sim-tag" role="note">
          ข้อมูลจำลอง
        </span>
      )}
    </header>
  );
}
