import { NotYours, Shell } from "@/app/ui/shell";
import { DeskShell } from "@/app/ui/v3/desk";
import { EmptyState, PageHeader, Panel } from "@/app/ui/v3/parts";
import { plantDateTime } from "@/lib/display";
import { bySymptom } from "@/lib/notes";
import { floorNotes } from "@/lib/notes-api";
import { homeFor } from "@/lib/screens";
import { ROLE_NAMES, requireAccount } from "@/lib/session";

const OUTCOME: Readonly<Record<string, string>> = {
  fixed: "แก้แล้ว",
  temporary_fix: "แก้ชั่วคราว",
  not_fixed: "ยังไม่หาย",
  no_problem_found: "ไม่พบปัญหา",
};

/**
 * What the technicians wrote when they closed a job (ADR-117).
 *
 * The note on the close screen was stored and read by nothing, so "step 3 needs
 * a 13 mm socket" reached nobody. Here it reaches the engineer who owns the
 * steps, grouped by the symptom it is about, newest first. There is no button:
 * a note that should become a step goes through the review queue, which records
 * who approved it (ADR-064).
 */
export default async function NotesPage() {
  const account = await requireAccount();
  if (account.role !== "engineer" && account.role !== "supervisor") {
    return (
      <Shell account={account} current="/notes">
        <NotYours home={homeFor(account.role)} what="หน้านี้เป็นของวิศวกรและหัวหน้ากะ" />
      </Shell>
    );
  }

  const { timezone, notes } = await floorNotes();
  const groups = bySymptom(notes);

  return (
    <DeskShell account={account} current="/notes">
      <PageHeader title="บันทึกจากช่าง" sub={`ตอนปิดงาน · ${ROLE_NAMES[account.role]}`} />
      <div className="v3-page">
        <p className="label v3-lead">
          ข้อความที่ช่างพิมพ์ไว้ตอนปิดงาน เรียงจากล่าสุด แยกตามอาการ ถ้าควรแก้ขั้นตอนซ่อม
          ให้แก้ผ่านการอนุมัติขั้นตอน ซึ่งบันทึกว่าใครอนุมัติ
        </p>

        {groups.length === 0 ? (
          <EmptyState>ยังไม่มีช่างเขียนบันทึกตอนปิดงาน</EmptyState>
        ) : (
          groups.map(([symptom, list], index) => (
            <Panel
              key={symptom}
              id={`notes-${index}`}
              title={list[0]?.symptom_title ?? symptom}
              aside={`${list[0]?.symptom_title ? `${symptom} · ` : ""}${list.length} บันทึก`}
            >
              <div className="v3-table-scroll">
                <table className="v3-table">
                  <thead>
                    <tr>
                      <th scope="col">ใบงาน</th>
                      <th scope="col">บันทึก</th>
                      <th scope="col">เครื่อง</th>
                      <th scope="col">ผล</th>
                      <th scope="col">ปิดเมื่อ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((one) => (
                      <tr key={one.work_order_ref}>
                        <th scope="row" className="mono">{one.work_order_ref}</th>
                        <td>“{one.note}”</td>
                        <td className="mono">{one.machine_id}</td>
                        <td>{one.outcome ? (OUTCOME[one.outcome] ?? one.outcome) : "ไม่ระบุผล"}</td>
                        <td className="num">{plantDateTime(one.closed_at, timezone)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          ))
        )}
      </div>
    </DeskShell>
  );
}
