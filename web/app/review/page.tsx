import { ChevronRight, CircleCheck } from "lucide-react";
import Link from "next/link";

import { Desk } from "@/app/review/desk";
import { NotYours, Shell } from "@/app/ui/shell";
import { Th } from "@/app/ui/v2/frame";
import { FirstVisit } from "@/app/ui/v2/guide";
import { homeFor } from "@/lib/screens";

import { groupByModel } from "@/lib/drafts";
import { requireAccount } from "@/lib/session";
import { reviewQueue } from "@/lib/review";

/**
 * The review queue, one machine model at a time.
 *
 * Grouping is the whole layout decision here. Reviewing an R-2000iC draft and
 * an M-710iC draft alternately means holding two manuals in mind at once, and
 * that is where a step from the wrong model gets waved through - the one thing
 * ADR-015's recall setting does not relax about (ADR-064).
 *
 * A supervisor may look and may not decide. That is not a softer version of the
 * same permission: a supervisor who cannot see the queue cannot ask why it is
 * not moving, which is their job, and the endpoints refuse them either way
 * (invariant 6).
 */
const OUTCOME: Record<string, string> = {
  repair: "ขั้นตอนซ่อม",
  diagnostic: "ไล่หาสาเหตุ",
  not_found: "ไม่พบในคู่มือ",
};

export default async function ReviewQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ model?: string; done?: string }>;
}) {
  const account = await requireAccount();
  if (account.role !== "engineer" && account.role !== "supervisor") {
    return (
      <Shell account={account} current="/review">
        <NotYours home={homeFor(account.role)} what="หน้านี้เป็นของวิศวกร" />
      </Shell>
    );
  }

  const groups = groupByModel(await reviewQueue());
  const { model: asked, done } = await searchParams;
  // What the last press did, said once on the page it lands on: the fourth
  // trial's engineer approved and dismissed and was shown nothing either time.
  const doneLine =
    done === "approved"
      ? "อนุมัติแล้ว ใบงานที่เปิดอยู่ของอาการนี้ซึ่งยังไม่มีขั้นตอนจะได้ขั้นตอนชุดนี้"
      : done === "returned"
        ? "ตีกลับแล้ว ระบบจะร่างใหม่โดยใช้สิ่งที่คุณเขียนเป็นคำถาม"
        : done === "dismissed"
          ? "ปิดร่างนี้แล้ว เหตุผลของคุณถูกบันทึกไว้"
          : null;
  const shown =
    groups.find((group) => group.machine_model === asked) ?? groups[0];

  return (
    <Desk account={account} current="/review" title="อนุมัติขั้นตอน">
      <h2 className="rq-h rq-top">คิวรีวิว · ร่างที่รอวิศวกรตรวจ</h2>
      <FirstVisit
        screen="review-queue"
        title="หน้านี้คือร่างขั้นตอนซ่อมที่รอวิศวกรตรวจ"
        lines={[
          "ระบบคัดขั้นตอนจากคู่มือเป็นร่าง ช่างจะได้ขั้นตอนก็ต่อเมื่อวิศวกรอนุมัติ",
          "ร่างแยกตามรุ่นเครื่อง ตรวจทีละรุ่น เพื่อไม่ให้ขั้นจากคู่มือรุ่นอื่นปนเข้ามา",
          "แตะร่างเพื่อเทียบทีละขั้นกับหน้าคู่มือ แล้วอนุมัติ ตีกลับ หรือปิดร่าง",
        ]}
      />

      {doneLine && (
        <p className="callout is-ok" role="status">
          <CircleCheck size={20} aria-hidden />
          <span>{doneLine}</span>
        </p>
      )}

      {groups.length === 0 ? (
        <p className="callout rq-empty">
          <span>ไม่มีใบรออนุมัติในคิวตอนนี้ — ร่างใหม่จะขึ้นมาเองเมื่อระบบร่างเสร็จ</span>
        </p>
      ) : (
        <>
          <h2 className="rq-h">รุ่นเครื่อง · ตรวจทีละรุ่น</h2>
          <nav className="rq-models" aria-label="เลือกรุ่นเครื่อง">
            {groups.map((group) => (
              <Link
                key={group.machine_model}
                href={`/review?model=${encodeURIComponent(group.machine_model)}`}
                aria-current={
                  group.machine_model === shown.machine_model
                    ? "page"
                    : undefined
                }
              >
                {group.machine_model} ({group.proposals.length})
              </Link>
            ))}
          </nav>

          {/* A "not found" result has nothing to approve, and the third trial's
              engineer read it as a draft waiting for a signature. It is a gap
              in the manuals that needs a decision, so it is listed as one. */}
          {[
            {
              title: "รออนุมัติ",
              rows: shown.proposals.filter((one) => one.outcome !== "not_found"),
              note: null,
            },
            {
              title: "คู่มือไม่มีคำตอบ ต้องตัดสินใจ",
              rows: shown.proposals.filter((one) => one.outcome === "not_found"),
              note: "ไม่มีขั้นตอนให้อนุมัติ ระบบค้นคู่มือแล้วไม่พบเรื่องนี้ เปิดดูแล้วเลือก: ตีกลับพร้อมคำถามที่ชัดขึ้น (เช่น บอกหน้าที่น่าจะมี) หรือปิดใบพร้อมเหตุผลถ้าคู่มือไม่มีเรื่องนี้จริง ระหว่างนี้ช่างจะเห็นว่ายังไม่มีขั้นตอน ให้ดูคู่มือหรือถามวิศวกร",
            },
          ]
            .filter((section) => section.rows.length > 0)
            .map((section) => (
              <section className="rq-sec" key={section.title}>
                <h2 className="rq-h">
                  {section.title} ({section.rows.length})
                </h2>
                {section.note !== null && <p className="muted">{section.note}</p>}
                {section.rows.map((one) => (
                <Link className="rq-row" href={`/review/${one.proposal_id}`} key={one.proposal_id}>
                  <span className="rq-what">
                    <b>
                      <Th>{one.symptom_title ?? one.symptom_code}</Th>
                    </b>
                    <span className="muted">
                      {one.origin === "technician"
                        ? "ช่างแย้ง"
                        : `ร่าง ยังไม่อนุมัติ · ${OUTCOME[one.outcome] ?? one.outcome}`}
                    </span>
                  </span>
                  <span className="muted rq-sub">
                    <span className="code">{one.symptom_code}</span>
                    {` · ${one.machine_model} · `}
                    <Th>{one.reason}</Th>
                  </span>
                  <span className="muted rq-sub">
                    {one.outcome === "not_found" ? "ไม่มีขั้นตอน" : `${one.steps} ขั้นตอน`}
                    {/* Shown rather than hidden: a draft that lost three steps to
                        the figure gate is a different thing from one that never had
                        them, and only the reviewer can tell which (ADR-037). */}
                    {one.rejected > 0 && ` · ถูกกันออก ${one.rejected} ขั้นตอน`}
                    {one.created_by !== null && ` · โดย ${one.created_by}`}
                  </span>
                  <ChevronRight className="rq-go" size={24} aria-hidden />
                </Link>
                ))}
              </section>
            ))}
        </>
      )}

      {account.role === "supervisor" && (
        <p className="muted rq-foot">
          {/* Invariant 6: the API refuses it, the button is not merely hidden. */}
          หัวหน้ากะดูคิวได้เพื่อจะได้ถามว่าทำไมคิวไม่ขยับ
          แต่การอนุมัติเป็นของวิศวกรเท่านั้น
        </p>
      )}
    </Desk>
  );
}
