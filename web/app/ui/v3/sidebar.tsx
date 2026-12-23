"use client";

/**
 * The desk sidebar (DESIGN-SYSTEM 4.2): Vercel's content, Claude's behaviour.
 *
 * One toggle that stays where it is; collapsed, the rail keeps only the
 * toggle, search, add (for roles that add work) and the avatar. The state is a
 * cookie the server reads, so the first paint is already right (PLAN M3); with
 * no cookie the width follows the screen (expanded from 1280 px) in CSS, and
 * this component reads the same media query once it runs.
 *
 * Search (⌘K / Ctrl+K) lists screens and machines the server passed in: a
 * filter over links, nothing fetched.
 */
import {
  BookOpenCheck,
  Bot,
  ClipboardList,
  Factory,
  FileQuestion,
  HardHat,
  Megaphone,
  Menu,
  NotebookPen,
  PanelLeft,
  Search,
  Settings,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { initials } from "@/lib/v3/format";
import { SIDEBAR_COOKIE, isCurrent, type NavGroup } from "@/lib/v3/nav";

import { createPortal } from "react-dom";

import { Mark } from "./mark";


/** One mark a screen, so the narrow rail and the phone's bar can stand without words beside them. */
const ICON: Readonly<Record<string, LucideIcon>> = {
  "/overview": Factory,
  "/board": ClipboardList,
  "/machines": Bot,
  "/technicians": HardHat,
  "/report": Megaphone,
  "/settings": Settings,
  "/review": BookOpenCheck,
  "/gaps": FileQuestion,
  "/loops": SlidersHorizontal,
  "/notes": NotebookPen,
};

/** Destinations on the phone's bottom bar; the rest are behind "เพิ่มเติม". */
const ON_THE_BAR = 4;

const WIDE = "(min-width: 1280px)";
function subscribeWide(changed: () => void): () => void {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}
function isWide(): boolean {
  return window.matchMedia(WIDE).matches;
}

export type SidebarState = "expanded" | "collapsed" | "auto";
export type SearchEntry = { label: string; hint?: string; href: string };

export function Sidebar({
  initial,
  current,
  groups,
  counts = {},
  plant,
  person,
  synthetic,
  search,
  signOut,
}: {
  initial: SidebarState;
  current: string;
  groups: NavGroup[];
  counts?: Record<string, number>;
  plant?: { name: string; detail?: string | null } | null;
  person: { name: string; role: string; shift?: string | null };
  synthetic: boolean;
  search: SearchEntry[];
  signOut?: (form: FormData) => void | Promise<void>;
}) {
  const [state, setState] = useState<SidebarState>(initial);
  const [open, setOpen] = useState(false);
  const panelId = useId();

  // With no cookie the width comes from CSS; the same media query names it for
  // `aria-expanded` once the page runs (the server assumes a wide screen).
  const wide = useSyncExternalStore(subscribeWide, isWide, () => true);
  const expanded = state === "auto" ? wide : state === "expanded";
  const toggle = useCallback(() => {
    const next = expanded ? "collapsed" : "expanded";
    document.cookie = `${SIDEBAR_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    setState(next);
  }, [expanded]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // `code`, not `key`: with the Thai layout active the K key reports "า".
      if ((event.metaKey || event.ctrlKey) && event.code === "KeyK") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const all = groups.flatMap((group) => group.items);
  const bar = all.slice(0, ON_THE_BAR);
  const rest = all.slice(ON_THE_BAR);

  return (
    <>
    <header className="v3-mtop">
      <Link href="/" className="v3-side-mark" aria-label="แจ้งซ่อมล่วงหน้า หน้าแรก">
        <Mark size={22} />
      </Link>
      {synthetic && (
        <span className="v3-sim-tag" role="note">
          ข้อมูลจำลอง
        </span>
      )}
      <button type="button" className="v3-iconbtn" aria-label="ค้นหา" onClick={() => setOpen(true)}>
        <Search size={22} aria-hidden="true" />
      </button>
    </header>
    <aside className="v3-sidebar" data-state={state}>
      <div className="v3-side-top">
        <Link href="/" className="v3-side-mark" aria-label="แจ้งซ่อมล่วงหน้า หน้าแรก">
          <Mark size={22} />
        </Link>
        <button
          type="button"
          className="v3-iconbtn v3-side-toggle"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-label={expanded ? "ย่อแถบเมนู" : "ขยายแถบเมนู"}
          onClick={toggle}
        >
          <PanelLeft size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="v3-side-rail">
        <button type="button" className="v3-iconbtn" aria-label="ค้นหา" onClick={() => setOpen(true)}>
          <Search size={18} aria-hidden="true" />
        </button>
        <nav aria-label="เมนูหลัก" className="v3-rail-nav">
          {all.map((item) => {
            const Icon = ICON[item.href] ?? Factory;
            const here = isCurrent(item.href, current);
            const count = counts[item.href] ?? 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={here ? "v3-iconbtn current" : "v3-iconbtn"}
                aria-current={here ? "page" : undefined}
                aria-label={count > 0 ? `${item.label} รอ ${count}` : item.label}
                title={item.label}
              >
                <Icon size={18} aria-hidden="true" />
                {count > 0 && <span className="v3-badge-n mono">{count}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="v3-side-panel" id={panelId}>
        {plant && (
          <div className="v3-plant">
            <span className="v3-plant-text">
              <span className="v3-plant-name">{plant.name}</span>
              {plant.detail && <span className="meta">{plant.detail}</span>}
            </span>
          </div>
        )}
        <button type="button" className="v3-side-search" onClick={() => setOpen(true)}>
          <Search size={16} aria-hidden="true" />
          <span>ค้นหา…</span>
          <kbd className="mono">Ctrl K</kbd>
        </button>
        <nav aria-label="เมนูหลัก" className="v3-nav">
          {groups.map((group, index) => (
            <div key={group.heading ?? index} className="v3-nav-group">
              {group.heading && <span className="v3-nav-heading">{group.heading}</span>}
              <ul>
                {group.items.map((item) => {
                  const here = isCurrent(item.href, current);
                  const count = counts[item.href];
                  const Icon = ICON[item.href] ?? Factory;
                  return (
                    <li key={item.href}>
                      <Link href={item.href} className={here ? "v3-nav-item current" : "v3-nav-item"} aria-current={here ? "page" : undefined}>
                        <Icon size={18} aria-hidden="true" />
                        <span>{item.label}</span>
                        {count !== undefined && count > 0 && <span className="v3-count mono">{count}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="v3-side-bottom">
        {synthetic && (
          <p className="v3-sim" role="note">
            <b>ข้อมูลจำลอง</b> · ไม่ใช่สัญญาณจริง
          </p>
        )}
        <div className="v3-person">
          <span className="v3-avatar dark" aria-hidden="true">
            {initials(person.name)}
          </span>
          <span className="v3-person-text">
            <span className="v3-person-name">{person.name}</span>
            <span className="meta">{[person.role, person.shift].filter(Boolean).join(" · ")}</span>
          </span>
          {signOut && (
            <form action={signOut}>
              <button type="submit" className="btn text v3-signout">
                ออก
              </button>
            </form>
          )}
        </div>
        {synthetic && (
          <span className="v3-sim-dot" role="note" title="ข้อมูลจำลอง · ไม่ใช่สัญญาณจริง">
            ข้อมูล
            <br />
            จำลอง
          </span>
        )}
      </div>

      {/* On the body, so nothing positioned in the page can paint over it. */}
      {open && createPortal(<Command entries={search} onClose={() => setOpen(false)} />, document.body)}
    </aside>
    <nav aria-label="เมนูหลัก" className="v3-mnav">
      {bar.map((item) => {
        const Icon = ICON[item.href] ?? Factory;
        const here = isCurrent(item.href, current);
        const count = counts[item.href] ?? 0;
        return (
          <Link key={item.href} href={item.href} aria-current={here ? "page" : undefined}>
            <Icon size={22} aria-hidden="true" />
            {item.label}
            {count > 0 && <span className="v3-badge-n mono">{count}</span>}
          </Link>
        );
      })}
      <details className="v3-mmore">
        <summary>
          <Menu size={22} aria-hidden="true" />
          เพิ่มเติม
        </summary>
        <div className="v3-mmore-panel">
          {rest.map((item) => {
            const Icon = ICON[item.href] ?? Factory;
            return (
              <Link key={item.href} href={item.href} aria-current={isCurrent(item.href, current) ? "page" : undefined}>
                <Icon size={20} aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
          <p className="label">{[person.name, person.role].join(" · ")}</p>
          {signOut && (
            <form action={signOut}>
              <button type="submit" className="btn">
                ออกจากระบบ
              </button>
            </form>
          )}
        </div>
      </details>
    </nav>
    </>
  );
}

/** The ⌘K list: type to filter, Enter or click to go, Esc to close. */
function Command({ entries, onClose }: { entries: SearchEntry[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hits = q ? entries.filter((e) => `${e.label} ${e.hint ?? ""}`.toLowerCase().includes(q)) : entries;
    return hits.slice(0, 50);
  }, [entries, query]);

  const dialog = useRef<HTMLDivElement>(null);

  // Focus goes into the search, stays in it while it is open (Tab wraps), and
  // returns to whatever opened it when it closes.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    input.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Captured first, so an open sheet behind the search does not close with it.
        event.stopImmediatePropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialog.current) return;
      const stops = [...dialog.current.querySelectorAll<HTMLElement>("input, button, a[href]")];
      if (stops.length === 0) return;
      const first = stops[0]!;
      const last = stops[stops.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      opener?.focus();
    };
  }, [onClose]);

  return (
    <div className="v3 v3-command-backdrop" onClick={onClose}>
      <div ref={dialog} className="v3-command" role="dialog" aria-modal="true" aria-label="ค้นหา" onClick={(event) => event.stopPropagation()}>
        <div className="v3-command-head">
          <Search size={18} aria-hidden="true" />
          <input
            ref={input}
            className="v3-command-input"
            placeholder={entries.some((e) => e.href.startsWith("/machines/")) ? "ค้นหาหน้าจอหรือเครื่อง เช่น MC-012" : "ค้นหาหน้าจอ"}
            aria-label="ค้นหา"
            aria-controls={listId}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button type="button" className="v3-iconbtn" aria-label="ปิด" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <ul id={listId} className="v3-command-list">
          {shown.length === 0 ? (
            <li className="v3-command-none">ไม่พบสิ่งที่ตรงกับ “{query}”</li>
          ) : (
            shown.map((entry) => (
              <li key={entry.href}>
                <Link href={entry.href} onClick={onClose}>
                  <span>{entry.label}</span>
                  {entry.hint && <span className="meta">{entry.hint}</span>}
                </Link>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
