import { Pill } from "@/app/ui/v3/parts";
import { plantDay, plantTime } from "@/lib/display";
import { rangeText, type StepReading } from "@/lib/work";

/**
 * What measured steps recorded (ADR-148), as a desk table: the value, the
 * range the order was judged against (copied from its own playbook snapshot),
 * and the server's verdict. Nothing here judges a value.
 */
export function ReadingsTable({
  rows,
  timezone,
  withRef = false,
}: {
  rows: (StepReading & { ref?: string })[];
  timezone: string;
  withRef?: boolean;
}) {
  return (
    <table className="fl3-table">
      <thead>
        <tr>
          {withRef && <th scope="col">ใบงาน</th>}
          <th scope="col">ขั้น</th>
          <th scope="col">ค่าที่วัดได้</th>
          <th scope="col">เกณฑ์</th>
          <th scope="col">ผล</th>
          <th scope="col">บันทึกเมื่อ</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((one) => (
          <tr key={`${one.ref ?? ""}-${one.step}`}>
            {withRef && <td className="mono">{`#${one.ref}`}</td>}
            <th scope="row" className="mono">{one.step}</th>
            <td className="mono">{valueText(one)}</td>
            <td className="mono">{one.kind === "number" ? rangeText(one) : "ผ่าน"}</td>
            <td>
              <Pill tone={one.out_of_spec ? "danger" : "ok"}>{one.out_of_spec ? "นอกเกณฑ์" : "อยู่ในเกณฑ์"}</Pill>
            </td>
            <td className="mono">{`${plantDay(one.at, timezone)} ${plantTime(one.at, timezone)}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function valueText(one: StepReading): string {
  if (one.kind === "pass_fail") return one.passed ? "ผ่าน" : "ไม่ผ่าน";
  return `${one.value ?? ""} ${one.unit ?? ""}`.trim();
}
