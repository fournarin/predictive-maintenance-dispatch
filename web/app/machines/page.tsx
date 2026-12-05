import Link from "next/link";

import { NotYours, Shell } from "@/app/ui/shell";
import { DeskShell } from "@/app/ui/v3/desk";
import { EmptyState, MachinePhoto, PageHeader } from "@/app/ui/v3/parts";
import { machines } from "@/lib/floor";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import "../floor.css";

/**
 * Every machine on the floor, in the order somebody walks past them (PLAN M9).
 * Read from `plant.yaml` through `GET /machines`; each row opens the machine.
 */
export default async function MachinesPage() {
  const account = await requireAccount();
  if (account.role !== "supervisor" && account.role !== "engineer") {
    return (
      <Shell account={account} current="/machines">
        <NotYours home={homeFor(account.role)} what="หน้าเครื่องจักรเป็นของหัวหน้ากะและวิศวกร" />
      </Shell>
    );
  }
  const all = await machines();
  const lines = [...new Set(all.map((m) => m.line_id))];
  return (
    <DeskShell account={account} current="/machines">
      <div className="fl3">
        <PageHeader title="เครื่องจักร" sub={`${all.length} เครื่อง · ${lines.length} สายการผลิต · เรียงตามลำดับสถานีในสาย`} />
        <div className="fl3-body">
          {all.length === 0 ? (
            <EmptyState>ผังโรงงานยังไม่มีเครื่องจักร (plant.yaml)</EmptyState>
          ) : (
            lines.map((line) => (
              <section key={line} className="v3-panel" aria-label={`สาย ${line}`}>
                <div className="v3-panel-head">
                  <h2>{`สาย ${line}`}</h2>
                </div>
                <table className="fl3-table">
                  <thead>
                    <tr>
                      <th scope="col">เครื่อง</th>
                      <th scope="col">รุ่น</th>
                      <th scope="col">สถานี</th>
                    </tr>
                  </thead>
                  <tbody>
                    {all
                      .filter((m) => m.line_id === line)
                      .map((m) => (
                        <tr key={m.machine_id}>
                          <td>
                            <Link className="fl3-machine" href={`/machines/${encodeURIComponent(m.machine_id)}`}>
                              <MachinePhoto photo={m.photo} size={32} alt="" />
                              <span className="mono">{m.machine_id}</span>
                            </Link>
                          </td>
                          <td>{m.model}</td>
                          <td>
                            <span className="mono">{m.seq}</span>
                            {m.station_name && ` · ${m.station_name}`}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </section>
            ))
          )}
        </div>
      </div>
    </DeskShell>
  );
}
