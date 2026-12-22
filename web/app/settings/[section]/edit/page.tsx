import Link from "next/link";
import { notFound } from "next/navigation";

import { NotYours, Shell } from "@/app/ui/shell";
import { DeskShell } from "@/app/ui/v3/desk";
import { PageHeader } from "@/app/ui/v3/parts";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { sectionOf, settings } from "@/lib/settings";
import "../../../floor.css";

import { DraftForm } from "./draft-form";

/**
 * Edit one settings file as text, check it, download it (ADR-154, option A of
 * ADR-151). The screen never writes the plant's configuration: the YAML files
 * stay what the system boots from, and a person applies a checked revision.
 */
export default async function EditSettings({ params }: { params: Promise<{ section: string }> }) {
  const account = await requireAccount();
  if (account.role !== "supervisor" && account.role !== "engineer") {
    return (
      <Shell account={account} current="/settings">
        <NotYours home={homeFor(account.role)} what="หน้าตั้งค่าเป็นของหัวหน้ากะและวิศวกร" />
      </Shell>
    );
  }
  const one = sectionOf((await params).section);
  if (!one) notFound();
  const file = (await settings()).files.find((each) => each.name === one.file);
  if (!file || !file.readable) notFound();
  return (
    <DeskShell account={account} current="/settings">
      <div className="fl3">
        <PageHeader
          title={`แก้ ${file.name}`}
          sub="แก้สำเนา ตรวจด้วยตัวตรวจของระบบ แล้วดาวน์โหลดไปให้วิศวกรนำไปใช้ หน้านี้ไม่ได้บันทึกค่าลงระบบ"
          below={
            <Link className="v3-chip" href={`/settings/${one.section}`}>
              กลับไปหน้า{one.label}
            </Link>
          }
        />
        <div className="fl3-body">
          <DraftForm section={one.section} file={file.name} text={file.text} base={file.sha256} />
        </div>
      </div>
    </DeskShell>
  );
}
