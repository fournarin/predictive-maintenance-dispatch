import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { NotThere, Shell } from "@/app/ui/shell";
import { PhoneFrame, Th } from "@/app/ui/v2/frame";
import { LockBar } from "@/app/ui/v2/signs";
import { HandoverForm } from "@/app/work/[ref]/handover/handover-form";
import { ENERGY_WORD, whoFor } from "@/app/work/[ref]/steps/energy";
import type { LockContext } from "@/app/work/[ref]/close/close-form";
import { plantTime } from "@/lib/display";
import { firstUnfinished } from "@/lib/energy";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { currentRound, lockStep, ticketAt } from "@/lib/work";

/** Putting the job down for the next person: how far it got, and what is still locked (ADR-025, ADR-135). */
export default async function HandoverPage({
  params,
  searchParams,
}: {
  params: Promise<{ ref: string }>;
  searchParams: Promise<{ reached?: string }>;
}) {
  const account = await requireAccount();
  const { ref } = await params;
  const { reached } = await searchParams;
  const [job, round] = await Promise.all([ticketAt(decodeURIComponent(ref)), currentRound()]);
  if (job === null) {
    return (
      <Shell account={account} current="/work">
        <NotThere home={homeFor(account.role)} what="ไม่พบใบงานนี้" />
      </Shell>
    );
  }
  const total = job.steps.length;
  const given = Number(reached);
  const at = Number.isInteger(given) && given >= 1 ? Math.min(given, total) : (job.step_reached ?? 1);
  const back = `/work/${encodeURIComponent(job.ref)}/steps${total > 0 ? `?step=${at}` : ""}`;
  const onJob = (job.locks ?? []).filter((one) => one.work_order_ref === job.ref);
  const said = (one: NonNullable<typeof job.locks>[number]) => `${one.lock_no} ที่ ${one.point_id} ใส่ ${plantTime(one.applied_at, round.timezone)} น.`;
  const mine = onJob.filter((one) => one.owner === account.user);
  const locks: LockContext = {
    mine: mine.map(said),
    mineShort: mine.map((one) => `${one.lock_no} ยังล็อก ${one.point_id}`),
    onJob: onJob.map(said),
    onMachine: (job.locks ?? []).map(said),
    otherJobs: (job.locks ?? []).filter((one) => one.work_order_ref !== job.ref).map((one) => `${one.owner_name} ที่ ${one.point_id} (${one.work_order_ref})`),
    hadMine: (job.confirmations ?? []).some((one) => one.item === "locked" && one.by === account.user),
    recordAt: lockStep(job, account.user),
    anybodyLocked: (job.confirmations ?? []).some((one) => one.item === "locked"),
    restoreLeft: null,
  };

  // "Got to step 2" was read as "step 2 is done", and step 2 is where the energy goes off: say which is which.
  const open = total > 0 ? (firstUnfinished(job.steps, job.confirmations ?? [], at, new Date(), whoFor(job, account.user))?.number ?? at) : at;
  const word = ENERGY_WORD[job.steps[open - 1]?.kind ?? "normal"];
  const doneTo = `${open > 1 ? `ทำแล้ว ${open - 1} จาก ${total} ขั้น` : `ยังไม่ได้ทำ จาก ${total} ขั้น`} · ขั้นที่ ${open}${word ? ` ${word}` : ""} ยังไม่เสร็จ`;

  return (
    <PhoneFrame
      top={
        <>
          <Link className="back" href={back} aria-label={total > 0 ? `กลับไปขั้นที่ ${at}` : "กลับไปหน้างาน"}>
            <ArrowLeft size={24} aria-hidden />
          </Link>
          <div className="tk-title">
            <h1>ส่งต่องาน</h1>
            <small>{[job.machine_id, job.station_name].filter(Boolean).join(" ")}</small>
          </div>
        </>
      }
    >
      <LockBar locks={job.locks ?? []} you={account.user} timezone={round.timezone} />
      {total > 0 && <p className="when"><Th>{doneTo}</Th></p>}
      <HandoverForm workOrder={job.ref} locks={locks} note={total > 0 ? `${doneTo} · ` : ""} />
    </PhoneFrame>
  );
}
