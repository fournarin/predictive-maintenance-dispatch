import { PLANT, type FaultKind } from "../engine/plant";
import type { Lang } from "./words";

/** What a technician takes along and does. The plant, its machines and its manuals are made up. */
export type Step = { do: string; why?: string; /** Part of making the machine safe, or of giving it back. */ lock?: boolean; /** Line of the manual page this step was drafted from. */ from?: number };
export type Procedure = { take: string[]; steps: (machine: string, axis: number) => Step[] };
export type Book = "arm" | "press";
export type Title = `${Book}-${FaultKind}`;
export const TITLES: Title[] = ["arm-bearing", "arm-motor", "arm-grease", "press-motor", "press-bearing", "press-grease"];
/** Where each one stands before the engineer has touched anything. */
export const AT_FIRST: Record<Title, "approved" | "draft" | "missing"> = {
  "arm-bearing": "approved", "arm-motor": "approved", "arm-grease": "approved", "press-motor": "approved", "press-bearing": "draft", "press-grease": "missing",
};
export const PAGE: Record<Title, number> = { "arm-bearing": 41, "arm-motor": 28, "arm-grease": 33, "press-motor": 19, "press-bearing": 47, "press-grease": 52 };
export const titleOf = (machine: number, kind: FaultKind): Title => `${PLANT[machine]!.type === "press" ? "press" : "arm"}-${kind}`;

// On axes 2 and 3 the motor is also what holds the arm up.
const falls = (axis: number) => axis === 2 || axis === 3;

const safeEn = (r: string, press = false): Step[] => [
  { do: `Tell the shift lead you are at ${r} and wait until it has stopped`, lock: true },
  { do: "Switch it off, lock the switch, hang your tag", why: "Everyone who works on it hangs their own lock. Keep your key on you.", lock: true },
  press
    ? { do: "Put the safety blocks under the ram", why: "Oil pressure does not hold it. Only the blocks do.", lock: true }
    : { do: "Wait for the drives to run down, then let the air and water out", why: "The time is on the cabinet door.", lock: true },
  { do: "Measure at the switch. It must show no voltage", why: "Then press start once. If anything moves, stop here and call the shift lead.", lock: true },
];
const backEn = (press = false): Step[] => [
  { do: "Count your tools and check that nobody is inside the fence", lock: true },
  press
    ? { do: "Take the blocks out, take your own lock and tag off, close the guard", lock: true }
    : { do: "Take your own lock and tag off, close the fence", lock: true },
  press ? { do: "Run one slow stroke with no sheet in" } : { do: "Fence closed, move it slowly with the pendant, then run one full cycle" },
];
const safeTh = (r: string, press = false): Step[] => [
  { do: `แจ้งหัวหน้ากะว่าถึง ${r} แล้ว รอจนเครื่องหยุดสนิท`, lock: true },
  { do: "ปิดสวิตช์ ล็อก\u2060กุญแจ แขวนป้าย", why: "ทุกคนที่ลงมือซ่อมต้องแขวนกุญแจของตัวเอง และเก็บลูกกุญแจไว้กับตัว", lock: true },
  press
    ? { do: "สอดบล็อกนิรภัยค้ำใต้แรม", why: "แรงดันน้ำมันพยุงแรมไว้ไม่ได้ มีแต่บล็อกที่ค้ำได้", lock: true }
    : { do: "รอให้ชุดขับคายไฟจนหมด แล้วปล่อยลมกับน้ำออก", why: "ต้องรอกี่นาทีดูที่ฝาตู้", lock: true },
  { do: "วัดไฟที่สวิตช์ ต้องไม่มีแรงดัน", why: "แล้วกดสตาร์ตหนึ่งครั้ง ถ้ามีอะไรขยับ ให้หยุดแล้วโทรหาหัวหน้ากะ", lock: true },
];
const backTh = (press = false): Step[] => [
  { do: "นับเครื่องมือให้ครบ ดูว่าไม่มีใครอยู่ในรั้ว", lock: true },
  press ? { do: "เอาบล็อกออก ปลดกุญแจกับป้ายของตัวเอง ปิดการ์ด", lock: true } : { do: "ปลดกุญแจกับป้ายของตัวเอง ปิดรั้ว", lock: true },
  press ? { do: "เดินช้าหนึ่งจังหวะ ไม่ใส่แผ่นเหล็ก" } : { do: "ปิดรั้วแล้วขยับช้าๆ ด้วยเพนแดนต์ จากนั้นเดินเต็มรอบหนึ่งครั้ง" },
];

const en: Record<Title, Procedure> = {
  "arm-bearing": {
    take: ["Spare motor", "New seal ring", "Hex keys", "Torque wrench", "Arm stand", "Voltage tester", "Your lock and tag"],
    steps: (r, a) => [
      ...safeEn(r),
      falls(a) ? { do: a === 2 ? "Put the stand under the arm and lock the balancing cylinder" : "Put the stand under the arm", why: `The motor's brake is what holds axis ${a} up. Without it the arm falls.` } : { do: `Pin axis ${a} so it cannot turn` },
      { do: "Unplug the motor, take out its bolts, draw it straight out" },
      { do: "New seal in, spare motor on, bolts tightened crosswise", why: "Use the torque in the manual for this model." },
      { do: "Take the stand or pin away, set the zero mark" },
      ...backEn(),
    ],
  },
  "arm-motor": {
    take: ["Spare fan unit", "Soft brush", "Hex keys", "Thermometer", "Voltage tester", "Your lock and tag"],
    steps: (r, a) => [
      ...safeEn(r),
      { do: `Mind the axis ${a} motor, it is hot`, why: "Wear gloves, and touch it only after five minutes." },
      { do: "Take the fan unit off, brush the dust out of the fins" },
      { do: "New fan unit on, plug in until it clicks" },
      ...backEn(),
    ],
  },
  "arm-grease": {
    take: ["Gear oil for this robot", "Drain pan and hose", "New plugs and washers", "Hex keys", "Voltage tester", "Your lock and tag"],
    steps: (r, a) => [
      ...safeEn(r),
      { do: `Open the top plug of the axis ${a} gearbox slowly`, why: "It may be under pressure. Keep your face away." },
      { do: "Drain the old oil and look at it", why: "Glitter means worn teeth. Take a picture for the shift lead." },
      { do: "Fill until it stands at the upper plug, new washers on both plugs" },
      ...backEn(),
    ],
  },
  "press-motor": {
    take: ["Spare fan and filter", "Soft brush", "Thermometer", "Voltage tester", "Your lock and tag"],
    steps: (r) => [
      ...safeEn(r, true),
      { do: "Go up by the ladder, hook on, open the motor hood" },
      { do: "Change the fan and filter, brush the fins", why: "The motor is hot. Wait until the thermometer shows under 50 °C." },
      ...backEn(true),
    ],
  },
  "press-bearing": {
    take: ["Bearing kit, crown side", "Feeler gauge", "Torque wrench", "Grease gun", "Voltage tester", "Your lock and tag"],
    steps: (r) => [
      ...safeEn(r, true),
      { do: "Take the crown cover off, two people", from: 1 },
      { do: "Measure the play at the main bearing before you loosen anything", why: "Write it down. The new one has to be under 0.12 mm.", from: 2 },
      { do: "Undo the cap bolts from the outside in, lift the cap with the hoist", from: 3 },
      { do: "New shells in, dry on the back, greased on the face", from: 4 },
      { do: "Cap on, tighten in three rounds to 480 Nm", from: 5 },
      { do: "Measure the play again", from: 2 },
      ...backEn(true),
    ],
  },
  "press-grease": {
    take: ["Guide grease", "Lint-free cloths", "Feeler gauge", "Voltage tester", "Your lock and tag"],
    steps: (r) => [
      ...safeEn(r, true),
      { do: "Wipe all four guides down to bare metal", from: 0 },
      { do: "Look for scratches you can feel with a fingernail", why: "If there are any, stop and call the engineer.", from: 1 },
      { do: "Blow the grease lines through until clean grease comes out", from: 2 },
      { do: "Set the gap on each guide to 0.10 mm", from: 3 },
      ...backEn(true),
    ],
  },
};

const th: typeof en = {
  "arm-bearing": {
    take: ["มอเตอร์สำรอง", "ซีลใหม่", "ประแจหกเหลี่ยม", "ประแจปอนด์", "ขารองแขน", "เครื่องวัดไฟ", "กุญแจล็อกและป้าย"],
    steps: (r, a) => [
      ...safeTh(r),
      falls(a) ? { do: a === 2 ? "เอาขารองค้ำแขน และล็อกกระบอกถ่วงน้ำหนัก" : "เอาขารองค้ำแขนไว้", why: `เบรกในมอเตอร์เป็นตัวพยุงแกน ${a} ถอดแล้วแขนจะตก` } : { do: `ใส่สลักกันแกน ${a} หมุน` },
      { do: "ถอดปลั๊กมอเตอร์ คลายโบลต์ แล้วดึงออกตรงๆ" },
      { do: "ใส่ซีลใหม่ ใส่มอเตอร์สำรอง ขันโบลต์ไขว้กัน", why: "ใช้แรงบิดตามคู่มือของรุ่นนี้" },
      { do: "เอาขารองหรือสลักออก แล้วตั้งศูนย์แกน" },
      ...backTh(),
    ],
  },
  "arm-motor": {
    take: ["ชุดพัดลมสำรอง", "แปรงขนนุ่ม", "ประแจหกเหลี่ยม", "เครื่องวัดอุณหภูมิ", "เครื่องวัดไฟ", "กุญแจล็อกและป้าย"],
    steps: (r, a) => [
      ...safeTh(r),
      { do: `ระวังมอเตอร์แกน ${a} ยังร้อน`, why: "ใส่ถุงมือ และรอห้านาทีก่อนจับ" },
      { do: "ถอดชุดพัดลม ปัดฝุ่นออกจากครีบระบายความร้อน" },
      { do: "ใส่ชุดพัดลมใหม่ เสียบปลั๊กจนดังคลิก" },
      ...backTh(),
    ],
  },
  "arm-grease": {
    take: ["น้ำมันเกียร์ของรุ่นนี้", "ถาดและสายถ่ายน้ำมัน", "จุกและแหวนรองใหม่", "ประแจหกเหลี่ยม", "เครื่องวัดไฟ", "กุญแจล็อกและป้าย"],
    steps: (r, a) => [
      ...safeTh(r),
      { do: `ค่อยๆ คลายจุกบนของชุดเกียร์แกน ${a}`, why: "ข้างในอาจมีแรงดัน อย่าก้มหน้าใกล้" },
      { do: "ถ่ายน้ำมันเก่าออก แล้วดูสี", why: "ถ้ามีผงแวววาวแปลว่าฟันเกียร์สึก ถ่ายรูปให้หัวหน้ากะ" },
      { do: "เติมจนถึงระดับจุกบน เปลี่ยนแหวนรองทั้งสองจุก" },
      ...backTh(),
    ],
  },
  "press-motor": {
    take: ["พัดลมและไส้กรองสำรอง", "แปรงขนนุ่ม", "เครื่องวัดอุณหภูมิ", "เครื่องวัดไฟ", "กุญแจล็อกและป้าย"],
    steps: (r) => [
      ...safeTh(r, true),
      { do: "ขึ้นบันได เกี่ยวสายกันตก เปิดฝาครอบมอเตอร์" },
      { do: "เปลี่ยนพัดลมกับไส้กรอง ปัดครีบให้สะอาด", why: "มอเตอร์ร้อน รอจนวัดได้ต่ำกว่า 50 °C" },
      ...backTh(true),
    ],
  },
  "press-bearing": {
    take: ["ชุดลูกปืนฝั่งหัวเครื่อง", "ฟิลเลอร์เกจ", "ประแจปอนด์", "ปืนอัดจาระบี", "เครื่องวัดไฟ", "กุญแจล็อกและป้าย"],
    steps: (r) => [
      ...safeTh(r, true),
      { do: "ยกฝาครอบหัวเครื่องออก ใช้สองคน", from: 1 },
      { do: "วัดระยะหลวมของลูกปืนหลักก่อนคลายอะไร", why: "จดค่าไว้ ของใหม่ต้องไม่เกิน 0.12 มม.", from: 2 },
      { do: "คลายโบลต์ฝาประกับจากนอกเข้าใน แล้วใช้รอกยกฝา", from: 3 },
      { do: "ใส่เปลือกลูกปืนใหม่ ด้านหลังแห้ง ด้านหน้าทาจาระบี", from: 4 },
      { do: "ปิดฝาประกับ ขันสามรอบจนถึง 480 นิวตันเมตร", from: 5 },
      { do: "วัดระยะหลวมอีกครั้ง", from: 2 },
      ...backTh(true),
    ],
  },
  "press-grease": {
    take: ["จาระบีรางนำ", "ผ้าไม่มีขน", "ฟิลเลอร์เกจ", "เครื่องวัดไฟ", "กุญแจล็อกและป้าย"],
    steps: (r) => [
      ...safeTh(r, true),
      { do: "เช็ดรางนำทั้งสี่ด้านจนเห็นเนื้อเหล็ก", from: 0 },
      { do: "ลูบหารอยขีดที่เล็บสะดุด", why: "ถ้ามี ให้หยุดแล้วเรียกวิศวกร", from: 1 },
      { do: "ไล่จาระบีในท่อจนออกมาสะอาด", from: 2 },
      { do: "ตั้งระยะรางแต่ละด้านไว้ที่ 0.10 มม.", from: 3 },
      ...backTh(true),
    ],
  },
};

/** The two manual pages the drafts come from. Written for this demo. */
const MANUAL_EN: Partial<Record<Title, string[]>> = {
  "press-bearing": [
    "Before any work on the crown, set the ram on its safety blocks and isolate the press at the main switch.",
    "The crown cover weighs 38 kg. It is removed by two persons.",
    "Check the running clearance of the main bearing with a feeler gauge. Permitted: 0.06 to 0.12 mm.",
    "Release the cap bolts in the order shown, outer bolts first. Lift the cap with the crown hoist.",
    "Fit new shells. The back of the shell stays dry. Coat the running face with grease class 2.",
    "Tighten the cap bolts in three stages: 160, 320 and 480 Nm.",
  ],
  "press-grease": [
    "Clean the four ram guides with lint-free cloth until the ground surface is visible.",
    "Scoring that catches a fingernail must be assessed by an engineer before the press is run again.",
    "Purge the guide lubrication lines until clean grease appears at every outlet.",
    "Guide clearance: 0.10 mm on each side, measured cold.",
  ],
};
const MANUAL_TH: typeof MANUAL_EN = {
  "press-bearing": [
    "ก่อนทำงานที่หัวเครื่อง ให้วางแรมลงบนบล็อกนิรภัย และตัดไฟที่สวิตช์หลัก",
    "ฝาครอบหัวเครื่องหนัก 38 กก. ต้องถอดด้วยสองคน",
    "ตรวจระยะหลวมของลูกปืนหลักด้วยฟิลเลอร์เกจ ค่าที่ยอมรับ 0.06 ถึง 0.12 มม.",
    "คลายโบลต์ฝาประกับตามลำดับในรูป เริ่มจากตัวนอก แล้วยกฝาด้วยรอกหัวเครื่อง",
    "ใส่เปลือกลูกปืนใหม่ ด้านหลังต้องแห้ง ทาจาระบีเบอร์ 2 ที่ผิวรับแรง",
    "ขันโบลต์ฝาประกับสามขั้น 160, 320 และ 480 นิวตันเมตร",
  ],
  "press-grease": [
    "เช็ดรางนำแรมทั้งสี่ด้านด้วยผ้าไม่มีขน จนเห็นผิวเจียร",
    "รอยขีดที่เล็บสะดุด ต้องให้วิศวกรประเมินก่อนเดินเครื่อง",
    "ไล่จาระบีในท่อหล่อลื่นรางนำ จนออกมาสะอาดทุกจุด",
    "ระยะรางนำ 0.10 มม. ต่อด้าน วัดตอนเครื่องเย็น",
  ],
};

export const PROCEDURES: Record<Lang, typeof en> = { en, th };
export const MANUAL: Record<Lang, typeof MANUAL_EN> = { en: MANUAL_EN, th: MANUAL_TH };

/** What is left to do safely when nobody has approved steps for a repair: make it safe, work from the manual, give it back. */
export const bare = (lang: Lang, machine: string, title: Title): Step[] => {
  const press = title.startsWith("press");
  return lang === "en"
    ? [...safeEn(machine, press), { do: `Do the repair from the manual, page ${PAGE[title]}`, why: "Nobody has approved the short steps for this one yet." }, ...backEn(press)]
    : [...safeTh(machine, press), { do: `ซ่อมตามคู่มือ หน้า ${PAGE[title]}`, why: "งานนี้ยังไม่มีขั้นตอนย่อที่วิศวกรอนุมัติ" }, ...backTh(press)];
};
