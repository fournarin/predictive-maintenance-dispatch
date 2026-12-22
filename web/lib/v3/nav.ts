/**
 * The desk sidebar's navigation, by role (DESIGN-SYSTEM 4.2, PLAN M3).
 *
 * Which screens a role is *shown* is decided here; what it may *do* is decided
 * by each endpoint (ADR-024, ADR-036 point 5). The list follows `lib/screens.ts`
 * - a route is offered only to the roles whose home tabs already include it -
 * plus the read-only machine and technician pages (PLAN M9), offered to the
 * two desk roles their endpoints admit, and the read-only settings (PHASE-2
 * item 4) for the same two.
 */
import type { Role } from "@/lib/session";

export type NavItem = { href: string; label: string };
export type NavGroup = { heading: string | null; items: NavItem[] };

const OVERVIEW = { href: "/overview", label: "ภาพรวม" };
const BOARD = { href: "/board", label: "ใบงาน" };
const REPORT = { href: "/report", label: "แจ้งซ่อม" };
const REVIEW = { href: "/review", label: "ตรวจขั้นตอน" };
const GAPS = { href: "/gaps", label: "ยังไม่มีขั้นตอน" };
const LOOPS = { href: "/loops", label: "ข้อเสนอปรับค่า" };
const NOTES = { href: "/notes", label: "บันทึกจากช่าง" };
const WORK = { href: "/work", label: "งานของฉัน" };
const MACHINES = { href: "/machines", label: "เครื่องจักร" };
const TECHNICIANS = { href: "/technicians", label: "ช่าง" };
const SETTINGS = { href: "/settings", label: "ตั้งค่า" };

const NAV: Readonly<Record<Role, NavGroup[]>> = {
  supervisor: [{ heading: null, items: [OVERVIEW, BOARD, MACHINES, TECHNICIANS, REPORT, SETTINGS] }],
  engineer: [
    { heading: null, items: [OVERVIEW, MACHINES, TECHNICIANS] },
    { heading: "วิศวกร", items: [REVIEW, GAPS, LOOPS, NOTES] },
    { heading: null, items: [SETTINGS] },
  ],
  technician: [{ heading: null, items: [WORK, REPORT] }],
  operator: [{ heading: null, items: [REPORT] }],
};

export function navFor(role: Role): NavGroup[] {
  return NAV[role];
}

/** Whether `href` is the item for the page at `path`: the item's own route or one under it. */
export function isCurrent(href: string, path: string): boolean {
  return path === href || path.startsWith(`${href}/`);
}

/** May this role open this desk route at all? Used to refuse rather than to hide (REQ-G-14). */
export function offers(role: Role, href: string): boolean {
  return NAV[role].some((group) => group.items.some((item) => isCurrent(item.href, href)));
}

/**
 * The cookie that remembers the sidebar's width. It lives here, not in the
 * sidebar's own module: that one is a client module, and a constant imported
 * from it into a server component is a client reference, not the string.
 */
export const SIDEBAR_COOKIE = "pdm_sidebar";
