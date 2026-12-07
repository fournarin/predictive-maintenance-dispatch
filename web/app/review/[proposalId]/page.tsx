import { CircleAlert, CircleCheck, ExternalLink, FileWarning, GitBranch, Ruler } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Decisions } from "@/app/review/[proposalId]/decisions";
import { Desk } from "@/app/review/desk";
import { NotThere, NotYours, Shell } from "@/app/ui/shell";
import { Th } from "@/app/ui/v2/frame";
import { ManualViewer, StepCard } from "@/app/ui/v3/parts";
import { FirstVisit } from "@/app/ui/v2/guide";
import { flagSteps, locate, type Located, type PageEvidence } from "@/lib/drafts";
import { evidence, proposal } from "@/lib/review";
import { conditionText, rangeText } from "@/lib/work";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";

/**
 * One proposal: the draft on the left, the page it was taken from on the right.
 *
 * No modal, and the evidence is not behind a tap. If a reviewer has to open a
 * PDF for every proposal, minutes-per-proposal climbs and people start waving
 * drafts through - which turns ADR-003's engineer-in-the-way from a control
 * into a formality (ADR-064).
 *
 * Which step's evidence is shown is a query parameter rather than client state,
 * so the panel arrives rendered with the page. On a laptop the two sit side by
 * side; on a phone the evidence follows the steps down the page, which is the
 * same reading order.
 */
const OUTCOME: Record<string, string> = {
  repair: "ขั้นตอนซ่อม",
  diagnostic: "ไล่หาสาเหตุ",
  not_found: "ไม่พบในคู่มือ",
};

export default async function ProposalPage({
  params,
  searchParams,
}: {
  params: Promise<{ proposalId: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const account = await requireAccount();
  // The same people as the queue itself. Without this the API's 403 surfaced
  // as "A server error occurred" to anybody who followed a kept link.
  if (account.role !== "engineer" && account.role !== "supervisor") {
    return (
      <Shell account={account} current="/review">
        <NotYours home={homeFor(account.role)} what="หน้านี้เป็นของวิศวกร" />
      </Shell>
    );
  }
  const { proposalId } = await params;
  const id = Number(proposalId);
  if (!Number.isInteger(id) || id <= 0) {
    notFound();
  }

  const draft = await proposal(id);
  if (draft === null) {
    return (
      <Shell account={account} current="/review">
        <NotThere home={homeFor(account.role)} what="ไม่พบร่างนี้" />
      </Shell>
    );
  }
  const steps = flagSteps(draft.steps);
  const asked = Number((await searchParams).step ?? 0);
  const chosen = Number.isInteger(asked) && asked >= 0 && asked < steps.length ? asked : 0;
  const step = steps[chosen];

  // Every cited page, once each, so each step can say whether its text is on its
  // page before the reviewer opens it (REQ-E-02). The check is the same exact
  // match as the highlight: nothing near enough is counted as found.
  const pages = new Map<string, PageEvidence | null>(
    await Promise.all(
      [...new Set(steps.map((one) => `${one.source_doc}#${one.page}`))].map(
        async (key) => [key, await evidence(key.slice(0, key.lastIndexOf("#")), Number(key.slice(key.lastIndexOf("#") + 1)))] as const,
      ),
    ),
  );
  const pageOf = (index: number) => {
    const one = steps[index]!;
    return pages.get(`${one.source_doc}#${one.page}`) ?? null;
  };
  const foundOf = (index: number): Located | null => {
    const at = pageOf(index);
    return at?.text != null ? locate(at.text, steps[index]!.text) : null;
  };
  const page = step === undefined ? null : pageOf(chosen);
  const found = step === undefined ? null : foundOf(chosen);
  // The manual viewer's page strip: the pages of this step's manual that the
  // draft cites, each opening the first step that cites it (PLAN M7). No page
  // images: the API stores a page's text, not a picture of it.
  const citedPages = step === undefined ? [] : [...new Set(steps.filter((one) => one.source_doc === step.source_doc).map((one) => one.page))].sort((a, b) => a - b);
  const stepAt = (n: number) => steps.findIndex((one) => step !== undefined && one.source_doc === step.source_doc && one.page === n);
  // Paragraphs as the index stored them; the whole page as one when the match
  // crosses a paragraph break, so the exact-match mark is never lost (ADR-146).
  const split = page?.text ? page.text.split(/\n{2,}/) : [];
  const paragraphs = found && !split.some((one) => one.includes(found.match)) ? [page!.text!] : split;
  // What needs a second look, named step by step - never counted (REQ-G-12).
  const attention = steps.flatMap((one, index) => {
    const notes: string[] = [];
    const at = pageOf(index);
    if (one.odd_document) notes.push(`ขั้น ${index + 1}: อ้างคนละเอกสารกับขั้นอื่น`);
    if (at === null) notes.push(`ขั้น ${index + 1}: ไม่พบเอกสารที่อ้างในระบบ`);
    else if (at.machine_model !== draft.machine_model) notes.push(`ขั้น ${index + 1}: หน้าคู่มือเป็นของรุ่น ${at.machine_model}`);
    else if (at.withdrawn) notes.push(`ขั้น ${index + 1}: คู่มือนี้ถูกถอนแล้ว`);
    if (at !== null && at.text !== null && foundOf(index) === null) notes.push(`ขั้น ${index + 1}: ไม่พบข้อความของขั้นนี้ในหน้า ${one.page}`);
    return notes;
  });
  const manuals = [...new Set([...pages.values()].filter((one): one is PageEvidence => one !== null).map((one) => one.title))];
  const kind = draft.origin === "technician" ? "ช่างแย้ง" : (OUTCOME[draft.outcome] ?? draft.outcome);
  const pending = draft.status === "pending";

  return (
    <Desk account={account} current="/review" title="อนุมัติขั้นตอน">
      <p className="rv-back">
        <Link href={`/review?model=${encodeURIComponent(draft.machine_model)}`}>คิวรีวิว</Link>
        <span className="muted">{` · ${draft.machine_model}`}</span>
      </p>

      <FirstVisit
        screen="review"
        title="หน้านี้ใช้ตรวจร่างขั้นตอนซ่อมก่อนถึงมือช่าง"
        lines={[
          "ระบบคัดร่างนี้จากคู่มือ ช่างจะยังไม่ได้รับจนกว่าวิศวกรอนุมัติ",
          "แตะขั้นทางซ้ายทีละขั้น แล้วเทียบกับหน้าคู่มือทางขวา ส่วนที่ไฮไลต์คือข้อความที่ร่างคัดมา",
          "ทุกขั้นตรงกับคู่มือ จึงกด \u201cอนุมัติ\u201d ด้านล่าง ถ้าไม่ตรง ตีกลับพร้อมคำถาม หรือปิดร่างพร้อมเหตุผล",
        ]}
      />

      <section className="rv-title" aria-labelledby="rv-h">
        <p>
          <span className="rv-tag">{pending ? "ร่าง ยังไม่อนุมัติ" : `ตัดสินแล้ว (${draft.status})`}</span>{" "}
          <span className="muted">{kind}</span>
        </p>
        <h2 id="rv-h">
          <Th>{draft.symptom_title ?? draft.symptom_code}</Th>
        </h2>
        <p className="muted">
          <span className="code">{draft.symptom_code}</span>
          {` · ${draft.machine_model} · ${steps.length > 0 ? `${steps.length} ขั้น` : "ไม่มีขั้นตอน"}`}
          {manuals.length > 0 && ` · ${manuals.join(", ")}`}
        </p>
        <p className="rv-reason">
          {/* The drafter's sentence names the code, which an engineer has to look up;
              the plant's name for it does not (trial 5). */}
          <Th>{draft.symptom_title ? draft.reason.split(draft.symptom_code).join(draft.symptom_title) : draft.reason}</Th>
        </p>
      </section>

      {!pending && (
        <p className="callout is-bad">
          <CircleAlert size={20} aria-hidden />
          <span>{`ใบนี้ถูกตัดสินไปแล้ว (${draft.status}) — ดูได้ แต่ตัดสินซ้ำไม่ได้`}</span>
        </p>
      )}

      {steps.length > 0 && (
        <section className={`callout rv-check${attention.length > 0 ? " is-bad" : " is-ok"}`} aria-label="ก่อนอนุมัติ">
          {attention.length > 0 ? <CircleAlert size={20} aria-hidden /> : <CircleCheck size={20} aria-hidden />}
          <div>
            <h3>{attention.length > 0 ? "ตรวจขั้นเหล่านี้กับคู่มือก่อนอนุมัติ" : "ข้อความทุกขั้นพบในหน้าคู่มือที่อ้าง"}</h3>
            {attention.length > 0 ? (
              <ul>
                {attention.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : (
              <p className="muted">ยังต้องอ่านเทียบเอง: ระบบตรวจแค่ว่าข้อความอยู่ในหน้านั้น ไม่ได้ตรวจว่าขั้นตอนถูก</p>
            )}
          </div>
        </section>
      )}

      <details className="legend">
        <summary>อ่านเครื่องหมายบนหน้านี้</summary>
        <dl>
          <div>
            <dt>
              <CircleCheck size={20} aria-hidden /> พบในหน้า
            </dt>
            <dd>ข้อความของขั้นนี้อยู่ในหน้าคู่มือที่อ้าง ตรงตัวอักษร</dd>
          </div>
          <div>
            <dt>
              <CircleAlert size={20} aria-hidden /> ไม่พบ
            </dt>
            <dd>หาข้อความของขั้นนี้ในหน้านั้นไม่เจอ ต้องเปิดคู่มือตรวจเอง</dd>
          </div>
          <div>
            <dt>
              <FileWarning size={20} aria-hidden /> คนละเอกสาร
            </dt>
            <dd>ขั้นนี้อ้างคู่มือคนละเล่มกับขั้นอื่นในร่าง</dd>
          </div>
          <div>
            <dt>
              <mark>ไฮไลต์</mark>
            </dt>
            <dd>ช่วงข้อความในหน้าคู่มือที่ร่างคัดมาเป็นขั้นที่เลือก</dd>
          </div>
        </dl>
      </details>

      <div className="rv-two">
        <section className="rv-steps" aria-labelledby="rv-steps-h">
          <h3 id="rv-steps-h">ร่าง · แตะขั้นเพื่อดูหน้าคู่มือ</h3>
          {steps.length === 0 ? (
            <p className="muted">ร่างนี้ไม่มีขั้นตอน — ระบบจึงไม่ส่งร่างนี้ให้ใช้ทั้งฉบับ</p>
          ) : (
            <div className="rv3-steps">
              {/* The builder's look, read-only in phase 1 (PLAN M7): one card a step. */}
              {steps.map((one, index) => {
                const at = pageOf(index);
                const ok = foundOf(index) !== null;
                return (
                  <StepCard
                    key={index}
                    n={index + 1}
                    state={index === chosen ? "current" : "todo"}
                    text={
                      <Link className="rv3-step-link" href={`?step=${index}`} scroll={false} aria-current={index === chosen ? "step" : undefined}>
                        {one.text}
                      </Link>
                    }
                    page={{ href: `?step=${index}`, label: `หน้า ${one.page}` }}
                  >
                    <span className="cite">
                      {/* At page level a mixed draft looks ordinary; at step level it reports itself (ADR-015). */}
                      {one.odd_document && (
                        <span className="flag">
                          <FileWarning size={18} aria-hidden /> คนละเอกสาร
                        </span>
                      )}
                      {at !== null && at.text !== null && (
                        <span className={ok ? "okay" : "flag"}>
                          {ok ? <CircleCheck size={18} aria-hidden /> : <CircleAlert size={18} aria-hidden />}
                          {ok ? "พบในหน้า" : "ไม่พบ"}
                        </span>
                      )}
                    </span>
                    {/* The range a technician will record against, and the words it was read from (ADR-148). */}
                    {one.field && one.field.kind !== "checkbox" && (
                      <span className="rv3-field">
                        <Ruler size={18} aria-hidden />
                        {one.field.kind === "number"
                          ? `ช่างต้องบันทึกค่าที่วัด · เกณฑ์ ${rangeText(one.field)}`
                          : "ช่างต้องบันทึกว่าผ่านหรือไม่ผ่าน"}
                        {one.field.source_text && (
                          <>
                            {" · จากคำว่า "}
                            <span lang="en">{`“${one.field.source_text}”`}</span>
                          </>
                        )}
                      </span>
                    )}
                    {/* When the step applies, and the words that say so (ADR-149). */}
                    {one.when && (
                      <span className="rv3-field">
                        <GitBranch size={18} aria-hidden />
                        {conditionText(one.when, draft.steps[one.when.step - 1]?.field?.kind)}
                        {one.when.measure_again && ` แล้วกลับไปวัดขั้นที่ ${one.when.step} อีกครั้ง`}
                        {" · จากคำว่า "}
                        <span lang="en">{`“${one.when.source_text}”`}</span>
                        {one.when.again_text && (
                          <>
                            {" และ "}
                            <span lang="en">{`“${one.when.again_text}”`}</span>
                          </>
                        )}
                      </span>
                    )}
                  </StepCard>
                );
              })}
            </div>
          )}

          {draft.rejected.length > 0 && (
            <details className="rv-rejected">
              <summary>{`ขั้นตอนที่ถูกกันออก (${draft.rejected.length})`}</summary>
              <ul>
                {draft.rejected.map((one, index) => (
                  <li key={index} className="muted">
                    {JSON.stringify(one)}
                  </li>
                ))}
              </ul>
              <p className="muted">
                ระบบกันไว้เพราะไม่ผ่านการตรวจตัวเลขหรือไม่ตรงกับข้อความในหน้านั้น
                คนที่บอกได้ว่าคู่มือผิดหรือ backend ผิด คือคนที่กำลังอ่านอยู่นี่
              </p>
            </details>
          )}

          {draft.tools.length > 0 && <p className="muted">{`เครื่องมือ: ${draft.tools.join(", ")}`}</p>}
        </section>

        <section className="rv-page" aria-labelledby="rv-page-h">
          <h3 id="rv-page-h">{step === undefined ? "หน้าคู่มือ" : `หน้าคู่มือของขั้น ${chosen + 1}`}</h3>
          {step === undefined ? (
            <p className="muted">ไม่มีขั้นตอนให้เทียบ</p>
          ) : page === null ? (
            <p className="muted">ไม่พบเอกสารที่ขั้นตอนนี้อ้างถึงในระบบแล้ว — ตรวจกับคู่มือฉบับจริงก่อนอนุมัติ</p>
          ) : (
            <>
              <p className="rv-src">
                <b>{`หน้า ${page.page}`}</b>
                {` · ${page.title}`}
                {page.edition !== null && ` · ${page.edition}`}
              </p>
              {/* The line ADR-015 does not relax: a candidate from another machine
                  model is labelled, never mixed in silently. */}
              {page.machine_model !== draft.machine_model && (
                <p className="callout is-bad">
                  <CircleAlert size={20} aria-hidden />
                  <span>{`หน้านี้มาจากคู่มือของรุ่น ${page.machine_model} ไม่ใช่ ${draft.machine_model}`}</span>
                </p>
              )}
              {page.withdrawn && (
                <p className="callout is-bad">
                  <CircleAlert size={20} aria-hidden />
                  <span>คู่มือฉบับนี้ถูกถอนออกจากการใช้งานแล้ว</span>
                </p>
              )}

              {page.text !== null && found === null && (
                <p className="callout is-bad">
                  <CircleAlert size={20} aria-hidden />
                  <span>{`ไม่พบข้อความของขั้นนี้ในหน้า ${page.page} ของ ${page.title} — ตรวจกับคู่มือก่อนอนุมัติ`}</span>
                </p>
              )}
              <ManualViewer
                file={page.title}
                edition={page.edition}
                page={page.page}
                pages={citedPages}
                hrefFor={(n) => `?step=${stepAt(n)}`}
                pdfHref={`/manual/${encodeURIComponent(page.document_id)}#page=${page.page}`}
                paragraphs={paragraphs}
                located={found}
                empty={
                  page.outcome === "not_indexed"
                    ? `หน้า ${page.page} ยังไม่ได้ถูก ingest เข้าดัชนี — เทียบกับไฟล์คู่มือเองก่อนอนุมัติ`
                    : `หน้านี้ไม่มีข้อความในดัชนี (${page.outcome}) — มักเป็นหน้าสแกน ต้องเปิดคู่มือดูเอง`
                }
              />

              {/* A range request, so this opens at the page rather than downloading the volume (ADR-019). */}
              <a
                className="b"
                href={`/manual/${encodeURIComponent(page.document_id)}#page=${page.page}`}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={20} aria-hidden />
                {`เปิดคู่มือที่หน้า ${page.page}`}
              </a>
            </>
          )}
        </section>
      </div>

      <div className="rv-decide">
        {account.role === "engineer" && pending ? (
          <Decisions
            proposalId={draft.proposal_id}
            steps={draft.steps.map((one) => one.text)}
            proposedSkill={draft.proposed_skill}
            proposedMinutes={draft.proposed_minutes}
            tools={draft.tools}
            skills={draft.skills ?? []}
            measured={draft.steps.flatMap((one, index) =>
              one.field && one.field.kind !== "checkbox"
                ? [{ number: index + 1, range: one.field.kind === "number" ? rangeText(one.field) : "ผ่าน/ไม่ผ่าน" }]
                : [],
            )}
          />
        ) : (
          <p className="muted">
            {account.role === "engineer"
              ? "ใบที่ตัดสินแล้วแก้ไม่ได้ — ประวัติคือหลักฐานว่าตอนนั้นระบบสั่งอะไร"
              : "การอนุมัติเป็นของวิศวกรเท่านั้น"}
          </p>
        )}
      </div>
    </Desk>
  );
}
