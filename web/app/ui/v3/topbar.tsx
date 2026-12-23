"use client";

/**
 * The bar over every desk screen, and the phone's bar under it (ADR-158).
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
  Moon,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { initials } from "@/lib/v3/format";
import { isCurrent, type NavGroup } from "@/lib/v3/nav";
import { THEME_COOKIE } from "@/lib/v3/theme";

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

export type SearchEntry = { label: string; hint?: string; href: string };

/**
 * The frame's one bar (ADR-158): where you are, the shift, the label that says
 * the data is synthetic, search, the theme and who is signed in. Across the top
 * rather than down the side, so the floor picture has the whole width.
 */
export function TopBar({
  current,
  groups,
  counts = {},
  person,
  synthetic,
  search,
  signOut,
  status,
}: {
  current: string;
  groups: NavGroup[];
  counts?: Record<string, number>;
  person: { name: string; role: string };
  synthetic: boolean;
  search: SearchEntry[];
  signOut?: (form: FormData) => void | Promise<void>;
  status?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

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
      <header className="v3-top">
        <Link href="/" className="v3-top-mark" aria-label="แจ้งซ่อมล่วงหน้า หน้าแรก">
          <Mark size={22} />
        </Link>
        <nav aria-label="เมนูหลัก" className="v3-top-nav">
          {all.map((item) => {
            const here = isCurrent(item.href, current);
            const count = counts[item.href] ?? 0;
            return (
              <Link key={item.href} href={item.href} aria-current={here ? "page" : undefined}>
                {item.label}
                {count > 0 && <span className="v3-badge-n">{count}</span>}
              </Link>
            );
          })}
        </nav>
        {status}
        {synthetic && (
          <span className="v3-sim-tag" role="note" title="ไม่ใช่สัญญาณจากเครื่องจริง">
            ข้อมูลจำลอง
          </span>
        )}
        <button type="button" className="v3-iconbtn v3-top-search" aria-label="ค้นหา" title="ค้นหา (Ctrl K)" onClick={() => setOpen(true)}>
          <Search size={20} aria-hidden="true" />
        </button>
        <ThemeButton />
        <details className="v3-top-me">
          <summary aria-label={`${person.name} ${person.role}`}>
            <span className="v3-avatar" aria-hidden="true">
              {initials(person.name)}
            </span>
          </summary>
          <div className="v3-top-panel">
            <p>
              <b>{person.name}</b>
              <span className="label">{person.role}</span>
            </p>
            <ThemeButton />
            {signOut && (
              <form action={signOut}>
                <button type="submit" className="btn">
                  ออกจากระบบ
                </button>
              </form>
            )}
          </div>
        </details>
      </header>
      {/* On the body, so nothing positioned in the page can paint over it. */}
      {open && createPortal(<Command entries={search} onClose={() => setOpen(false)} />, document.body)}
      <nav aria-label="เมนูหลักด้านล่าง" className="v3-mnav">
        {bar.map((item) => {
          const Icon = ICON[item.href] ?? Factory;
          const here = isCurrent(item.href, current);
          const count = counts[item.href] ?? 0;
          return (
            <Link key={item.href} href={item.href} aria-current={here ? "page" : undefined}>
              <Icon size={22} aria-hidden="true" />
              {item.label}
              {count > 0 && <span className="v3-badge-n">{count}</span>}
            </Link>
          );
        })}
        {rest.length > 0 && (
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
            </div>
          </details>
        )}
      </nav>
    </>
  );
}

/** Light or dark, kept in a cookie the server reads. Before a choice, the device's own. */
export function ThemeButton() {
  function flip() {
    const root = document.documentElement;
    const now = root.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = now === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <button type="button" className="v3-iconbtn v3-theme" aria-label="สลับโหมดมืดและสว่าง" title="สลับโหมดมืดและสว่าง" onClick={flip}>
      <Moon size={20} aria-hidden="true" />
      <Sun size={20} aria-hidden="true" />
    </button>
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

  const machine = entries.find((e) => e.href.startsWith("/machines/"));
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
            placeholder={machine ? `ค้นหาหน้าจอหรือเครื่อง เช่น ${machine.label}` : "ค้นหาหน้าจอ"}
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
