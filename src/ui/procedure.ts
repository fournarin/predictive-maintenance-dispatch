import type { FaultKind } from "../engine/plant";
import type { Lang } from "./words";

/** What a technician takes along and does, for the three repairs on this made-up line. */
type Step = { do: string; why?: string };
type Procedure = { take: string[]; steps: (machine: string, axis: number) => Step[] };

// On axes 2 and 3 the motor is also what holds the arm up.
const falls = (axis: number) => axis === 2 || axis === 3;

const en: Record<FaultKind, Procedure> = {
  bearing: {
    take: ["Spare motor", "New seal ring", "Hex keys", "Torque wrench", "Arm stand", "Your lock and tag"],
    steps: (r, a) => [
      { do: `Tell the shift lead you are at ${r} and wait until it has stopped at home` },
      { do: "Switch it off, lock the switch, hang your tag", why: "Keep the key on you. Nobody else opens your lock." },
      { do: "Press start on the pendant. It must stay dead", why: "If anything moves, stop here and find the second feed." },
      falls(a) ? { do: "Put the stand under the arm", why: `The motor's brake is what holds axis ${a} up. Without it the arm falls.` } : { do: `Pin axis ${a} so it cannot turn` },
      { do: "Unplug the motor, take out its bolts, draw it straight out" },
      { do: "New seal in, spare motor on, bolts tightened crosswise", why: "Use the torque from the manual for this model." },
      { do: "Stand away, lock off, zero mark set", why: "Move the axis slowly by hand first, then run one full cycle." },
    ],
  },
  motor: {
    take: ["Spare fan unit", "Soft brush", "Hex keys", "Thermometer", "Your lock and tag"],
    steps: (r, a) => [
      { do: `Tell the shift lead you are at ${r} and wait until it has stopped at home` },
      { do: "Switch it off, lock the switch, hang your tag", why: "Keep the key on you. Nobody else opens your lock." },
      { do: "Press start on the pendant. It must stay dead" },
      { do: `Mind the axis ${a} motor, it is hot`, why: "Wear gloves, or give it five minutes." },
      { do: "Take the fan unit off, brush the weld dust out of the fins" },
      { do: "New fan unit on, plug in until it clicks" },
      { do: "Lock off, run one full cycle, feel for air at the fins" },
    ],
  },
  grease: {
    take: ["Gear oil for this robot", "Drain pan and hose", "New plugs and washers", "Hex keys", "Your lock and tag"],
    steps: (r, a) => [
      { do: `Tell the shift lead you are at ${r} and wait until it has stopped at home` },
      { do: "Switch it off, lock the switch, hang your tag", why: "Keep the key on you. Nobody else opens your lock." },
      { do: "Press start on the pendant. It must stay dead" },
      { do: `Open the top plug of the axis ${a} gearbox slowly`, why: "It may be under pressure. Keep your face away." },
      { do: "Drain the old oil and look at it", why: "Glitter means worn teeth. Take a picture for the shift lead." },
      { do: "Fill until it stands at the upper plug, new washers on both plugs" },
      { do: "Lock off, move the axis slowly by hand, then run one full cycle", why: "Wipe the plugs and look again for a leak." },
    ],
  },
};

const th: typeof en = {
  bearing: {
    take: ["มอเตอร์สำรอง", "ซีลใหม่", "ประแจหกเหลี่ยม", "ประแจปอนด์", "ขารองแขน", "กุญแจล็อกและป้าย"],
    steps: (r, a) => [
      { do: `แจ้งหัวหน้ากะว่าถึง ${r} แล้ว รอจนหุ่นยนต์หยุดที่ท่าพัก` },
      { do: "ปิดสวิตช์ ล็อกกุญแจ แขวนป้าย", why: "เก็บกุญแจไว้กับตัว ห้ามคนอื่นปลดล็อกแทน" },
      { do: "กดสตาร์ตที่เพนแดนต์ ต้องไม่มีอะไรขยับ", why: "ถ้ายังขยับ ให้หยุดแล้วหาไฟอีกทางที่ยังจ่ายอยู่" },
      falls(a) ? { do: "เอาขารองค้ำแขนไว้", why: `เบรกในมอเตอร์เป็นตัวพยุงแกน ${a} ถอดแล้วแขนจะตก` } : { do: `ใส่สลักกันแกน ${a} หมุน` },
      { do: "ถอดปลั๊กมอเตอร์ คลายโบลต์ แล้วดึงออกตรงๆ" },
      { do: "ใส่ซีลใหม่ ใส่มอเตอร์สำรอง ขันโบลต์ไขว้กัน", why: "ใช้แรงบิดตามคู่มือของรุ่นนี้" },
      { do: "ถอยออกมา ปลดล็อก ตั้งศูนย์แกน", why: "ขยับช้าๆ ด้วยเพนแดนต์ก่อน แล้วค่อยเดินเต็มรอบหนึ่งครั้ง" },
    ],
  },
  motor: {
    take: ["ชุดพัดลมสำรอง", "แปรงขนนุ่ม", "ประแจหกเหลี่ยม", "เครื่องวัดอุณหภูมิ", "กุญแจล็อกและป้าย"],
    steps: (r, a) => [
      { do: `แจ้งหัวหน้ากะว่าถึง ${r} แล้ว รอจนหุ่นยนต์หยุดที่ท่าพัก` },
      { do: "ปิดสวิตช์ ล็อกกุญแจ แขวนป้าย", why: "เก็บกุญแจไว้กับตัว ห้ามคนอื่นปลดล็อกแทน" },
      { do: "กดสตาร์ตที่เพนแดนต์ ต้องไม่มีอะไรขยับ" },
      { do: `ระวังมอเตอร์แกน ${a} ยังร้อน`, why: "ใส่ถุงมือ หรือรอสักห้านาที" },
      { do: "ถอดชุดพัดลม ปัดฝุ่นเชื่อมออกจากครีบระบายความร้อน" },
      { do: "ใส่ชุดพัดลมใหม่ เสียบปลั๊กจนดังคลิก" },
      { do: "ปลดล็อก เดินเต็มรอบหนึ่งครั้ง แล้วเช็กว่ามีลมที่ครีบ" },
    ],
  },
  grease: {
    take: ["น้ำมันเกียร์ของรุ่นนี้", "ถาดและสายถ่ายน้ำมัน", "จุกและแหวนรองใหม่", "ประแจหกเหลี่ยม", "กุญแจล็อกและป้าย"],
    steps: (r, a) => [
      { do: `แจ้งหัวหน้ากะว่าถึง ${r} แล้ว รอจนหุ่นยนต์หยุดที่ท่าพัก` },
      { do: "ปิดสวิตช์ ล็อกกุญแจ แขวนป้าย", why: "เก็บกุญแจไว้กับตัว ห้ามคนอื่นปลดล็อกแทน" },
      { do: "กดสตาร์ตที่เพนแดนต์ ต้องไม่มีอะไรขยับ" },
      { do: `ค่อยๆ คลายจุกบนของชุดเกียร์แกน ${a}`, why: "ข้างในอาจมีแรงดัน อย่าก้มหน้าใกล้" },
      { do: "ถ่ายน้ำมันเก่าออก แล้วดูสี", why: "ถ้ามีผงแวววาวแปลว่าฟันเกียร์สึก ถ่ายรูปให้หัวหน้ากะ" },
      { do: "เติมจนถึงระดับจุกบน เปลี่ยนแหวนรองทั้งสองจุก" },
      { do: "ปลดล็อก ขยับแกนช้าๆ ด้วยเพนแดนต์ แล้วเดินเต็มรอบหนึ่งครั้ง", why: "เช็ดรอบจุกแล้วดูซ้ำว่าไม่ซึม" },
    ],
  },
};

export const PROCEDURES: Record<Lang, typeof en> = { en, th };
