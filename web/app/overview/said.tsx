import { CircleAlert, CircleCheck, X } from "lucide-react";
import Link from "next/link";

import type { PersonOnShift } from "@/lib/control";
import { ticketAt } from "@/lib/work";

import { TakeBack, type Desk } from "./ask";

/** What a press leaves in the address, on either of the lead's screens. */
export type Pressed = { confirmed?: string; rejected?: string; brought?: string; back?: string; released?: string; given?: string; to?: string; error?: string };

/**
 * What the last press did, by machine and by name, with the way to undo a send.
 * Over the page and not in it, so nothing moves under the next press.
 */
export async function Said({ params, people, desk, close, open }: { params: Pressed; people: PersonOnShift[]; desk: Desk; close: string; open: (ref: string) => string }) {
  const ref = params.given ?? params.confirmed ?? params.rejected ?? params.brought ?? params.back ?? params.released ?? null;
  if (ref === null && !params.error) return null;
  const about = ref ? await ticketAt(ref) : null;
  const what = about?.machine_id ?? ref;
  const to = params.to ?? (people.filter((person) => person.stretches.some((one) => one.ref === ref)).map((person) => person.name).join(" และ ") || "ช่าง");
  const said = params.rejected
    ? `พัก ${what} ไว้ก่อน`
    : params.back
      ? `เรียกงาน ${what} กลับแล้ว`
      : params.brought
        ? `เรียกงาน ${what} กลับแล้ว รอระบบเสนอช่าง`
        : params.released
          ? `ปล่อยงาน ${what} แล้ว รอระบบเสนอช่าง`
          : `ส่ง ${what} ให้ ${to} แล้ว${about?.steps.length === 0 ? " ต้องได้จุดล็อกก่อนเข้าเซลล์" : ""}`;
  return (
    <div className={params.error ? "ctl-said bad" : "ctl-said"} role={params.error ? "alert" : "status"}>
      {params.error ? <CircleAlert size={20} aria-hidden="true" /> : <CircleCheck size={20} aria-hidden="true" />}
      <p>{params.error ?? (ref && about ? <Link href={open(ref)}>{said}</Link> : said)}</p>
      {about?.status === "assigned" && !params.error && <TakeBack ref_={about.ref} desk={desk} />}
      <Link className="v3-iconbtn" href={close} aria-label="ปิดข้อความ">
        <X size={18} aria-hidden="true" />
      </Link>
    </div>
  );
}
