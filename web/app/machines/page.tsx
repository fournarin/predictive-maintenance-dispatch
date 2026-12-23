import Link from "next/link";

import { NotYours, Shell } from "@/app/ui/shell";
import { DeskShell } from "@/app/ui/v3/desk";
import { EmptyState, FilterChips, MachinePhoto, PageHeader } from "@/app/ui/v3/parts";
import { machines } from "@/lib/floor";
import { machineHealth } from "@/lib/overview";
import { homeFor } from "@/lib/screens";
import { requireAccount } from "@/lib/session";
import { currentRound } from "@/lib/work";
import { MachineHealth } from "./health";
import "../floor.css";

/**
 * Every machine on the floor, in the order somebody walks past them (PLAN M9).
 * Read from `plant.yaml` through `GET /machines`; each row opens the machine.
 */
/** Rows a page, the same ceiling the board pages at (PLAN 7.2). */
const PAGE_SIZE = 50;

export default async function MachinesPage({ searchParams }: { searchParams: Promise<{ line?: string; page?: string }> }) {
  const account = await requireAccount();
  if (account.role !== "supervisor" && account.role !== "engineer") {
    return (
      <Shell account={account} current="/machines">
        <NotYours home={homeFor(account.role)} what="หน้าเครื่องจักรเป็นของหัวหน้ากะและวิศวกร" />
      </Shell>
    );
  }
  const params = await searchParams;
  const [all, health, round] = await Promise.all([machines(), machineHealth(), currentRound()]);
  const lines = [...new Set(all.map((m) => m.line_id))];
  const line = lines.find((one) => one === params.line) ?? lines[0];
  const onLine = all.filter((m) => m.line_id === line);
  const pages = Math.max(1, Math.ceil(onLine.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.trunc(Number(params.page ?? 1)) || 1), pages);
  const rows = onLine.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const href = (l: string, p = 1) => `/machines?line=${encodeURIComponent(l)}${p > 1 ? `&page=${p}` : ""}`;
  return (
    <DeskShell account={account} current="/machines">
      <div className="fl3">
        <PageHeader
          title="เครื่องจักร"
          sub={`${all.length} เครื่อง · ${lines.length} สายการผลิต · เรียงตามลำดับสถานีในสาย`}
          below={
            lines.length > 1 ? (
              <FilterChips
                label="สายการผลิต"
                chips={lines.map((one) => ({
                  label: `สาย ${one} · ${all.filter((m) => m.line_id === one).length}`,
                  href: href(one),
                  selected: one === line,
                }))}
              />
            ) : undefined
          }
        />
        <div className="fl3-body">
          {all.length === 0 || line === undefined ? (
            <EmptyState>ผังโรงงานยังไม่มีเครื่องจักร (plant.yaml)</EmptyState>
          ) : (
            <section className="v3-panel" aria-labelledby="line-h">
              <div className="v3-panel-head">
                <h2 id="line-h">{`สาย ${line}`}</h2>
                <span className="meta">{`${onLine.length} เครื่อง`}</span>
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
                  {rows.map((m) => (
                    <tr key={m.machine_id}>
                      <th scope="row">
                        <Link className="fl3-machine" href={`/machines/${encodeURIComponent(m.machine_id)}`}>
                          <MachinePhoto photo={m.photo} size={32} alt="" />
                          <span className="mono">{m.machine_id}</span>
                        </Link>
                      </th>
                      <td>{m.model}</td>
                      <td>
                        <span className="mono">{m.seq}</span>
                        {m.station_name && ` · ${m.station_name}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {pages > 1 && (
                <nav className="fl3-pager" aria-label="หน้ารายการเครื่อง">
                  <span className="meta">{`${(page - 1) * PAGE_SIZE + 1}–${(page - 1) * PAGE_SIZE + rows.length} จาก ${onLine.length}`}</span>
                  {page > 1 && <Link className="fl3-target" href={href(line, page - 1)}>ก่อนหน้า</Link>}
                  {page < pages && <Link className="fl3-target" href={href(line, page + 1)}>หน้าถัดไป</Link>}
                </nav>
              )}
            </section>
          )}
          <MachineHealth health={health} timezone={round.timezone} />
        </div>
      </div>
    </DeskShell>
  );
}
