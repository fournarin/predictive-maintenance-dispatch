# Design system, third generation

Every value here has a reason next to it. If you change a value, change the
reason too, in the same commit.

The direction in one line: **a white, quiet work tool in the MaintainX family,
where colour appears only when something needs a person.**

---

## 1. Principles

1. **Colour means state, nothing else.** Grey and white carry the layout; red,
   amber, blue and green appear only for a state (over threshold, predicted,
   in progress, done). This is the ISA-101 rule for plant HMIs: an operator who
   sees colour must be able to assume something is abnormal. It is also why the
   mockups look calm and the old screens looked busy.
2. **One primary action per view.** The blue filled button is the thing to do
   next (confirm, approve, save). Everything else is a bordered or text button.
3. **Real things look real.** Identifiers in a mono face, units always shown,
   sources always one click away (a manual page, a rule file). Products people
   trust show where a number came from.
4. **Text before icons.** Navigation is text. Icons only where a word would be
   clumsy: search, add, back, close, sidebar toggle. The owner rejected icon
   rails and icon fonts as looking machine-made.
5. **Dense on desks, large on phones.** Desk screens are read by a shift lead
   or engineer sitting down; phone screens by a technician standing at a
   machine, possibly in gloves.

---

## 2. Colour tokens

Use as CSS custom properties in `web/app/ui/v3/tokens.css`.

| Token | Value | Use | Reason |
|---|---|---|---|
| `--bg-page` | `#F6F7F9` | page background behind cards and lists | separates white surfaces without borders everywhere |
| `--bg-surface` | `#FFFFFF` | cards, panels, detail pane | |
| `--bg-subtle` | `#F9FAFB` | table headers, inset blocks | |
| `--bg-sidebar` | `#FAFAFA` | sidebar | Vercel's sidebar tone; reads as chrome, not content |
| `--bg-selected` | `#EBEBEB` | selected sidebar item | neutral, so blue stays free for state |
| `--line` | `#E5E7EB` | borders, dividers | |
| `--line-strong` | `#D1D5DB` | input and secondary-button borders | inputs must be visible (WCAG 1.4.11, 3:1) |
| `--ink` | `#111827` | primary text | |
| `--ink-2` | `#374151` | body text in dense areas | |
| `--ink-3` | `#6B7280` | labels, metadata | 4.8:1 on white, passes AA |
| `--ink-4` | `#9CA3AF` | timestamps and counts only, never sentences | fails AA for body text; keep to non-essential |
| `--primary` | `#2563EB` | primary button, links, selected tab underline in lists | MaintainX-like blue, 5.2:1 on white |
| `--primary-hover` | `#1D4ED8` | | already the app's `themeColor` |
| `--primary-tint` | `#EFF4FF` | selected card, selected status button | |
| `--danger` / `--danger-tint` | `#B91C1C` / `#FEE2E2` | over threshold, failed, out of spec | text colour 6.5:1 |
| `--warn` / `--warn-tint` | `#B45309` / `#FEF3C7` | predicted, held, needs attention | amber text must be the dark shade for contrast |
| `--ok` / `--ok-tint` | `#15803D` / `#DCFCE7` | done, within spec, available | |
| `--pm` / `--pm-tint` | `#1E3A8A` / `#E8EEF8` | scheduled (PM) work | PM is planned, not alarming: a muted blue |
| `--sim` / `--sim-tint` | `#8A6200` / `#FFF7E0` | the synthetic-data label | must stay visible on every screen (PLAN rule 9) |

Status → colour is fixed:

| State in the system | Colour | Label (Thai, existing strings win if they exist) |
|---|---|---|
| Finding over threshold | danger | เกินเกณฑ์ |
| Finding predicted | warn | คาดว่าจะเกิน + ETA |
| Proposal awaiting confirmation | neutral grey dot | รอยืนยัน |
| Held / blocked | warn | พักไว้ |
| In progress | primary | กำลังซ่อม / กำลังทำ |
| Done | ok | เสร็จ |
| Scheduled PM | pm | ตามรอบ PM |

---

## 3. Type, spacing, shape

**Fonts** (already self-hosted through `next/font`, so they work offline):
Thai body in IBM Plex Sans Thai **Looped** (requirement from the November trial,
see PLAN section 2); Latin in IBM Plex Sans (the Thai family's own Latin is
fine if it avoids a second download); codes, IDs, numbers with units in
IBM Plex Mono. Two weights: 400 and 600 (500 only if Looped lacks 600 at a
size).

| Role | Size / line height | Use |
|---|---|---|
| Page title | 20 / 28, 600 | "ใบงาน", "ภาพรวมโรงงาน" |
| Detail title | 20 / 28, 600 | work order title in the detail pane |
| Section title | 14–15 / 22, 600 | "ข้อมูลประกอบการซ่อม", "กิจกรรม" |
| Body | 14 / 22 desk, 15 / 24 phone | Thai needs ≥1.5 line height for stacked vowels and tone marks |
| Label | 12 / 18, 400, `--ink-3` | field labels, metadata |
| Mono | 12–14 | `#1042`, `MC-018`, `42 Nm`, `1,180 rpm` |

**Spacing**: 4 px grid. Inside a group 8; between groups 16–24; page padding
20–24 desk, 12–16 phone. **Radius**: 6 for cards and panels, 4 for buttons and
inputs, 999 for filter chips and status pills, 50% for avatars. In back-office
screens buttons are pills (owner's request). **Elevation**: borders, not
shadows; one soft shadow only on the manual page so it reads as paper.

**Motion**: sidebar width 200 ms ease; nothing else animates. Respect
`prefers-reduced-motion` (no transition).

---

## 4. Layout

### 4.1 Desk screens (≥1024 px)

```
┌ sidebar 240 (collapsed 56) ┬ page header: title · view switch · search · primary action ┐
│ F mark            [toggle] │ filter chips                                              │
│ plant switcher             ├───────────────────────┬───────────────────────────────────┤
│ search ⌘K                  │ list 400              │ detail                            │
│ nav (text)                 │ cards on --bg-page    │ title · actions                   │
│ ── วิศวกร                  │                       │ tabs                              │
│ ── ระบบ                    │                       │ status buttons                    │
│ synthetic-data label       │                       │ fields · context · activity       │
│ user · role · shift        │                       │                                   │
└────────────────────────────┴───────────────────────┴───────────────────────────────────┘
```

No top bar: the sidebar already holds the mark, the plant and the user. This
gives the content the full height (owner's review: the top bar held almost
nothing).

### 4.2 Sidebar

- **Expanded** (240 px): F mark, toggle button top right, plant switcher (shows
  the plant/line from config; a single plant shows no chevron), search with
  ⌘K hint (opens a command list of routes and machine IDs), text navigation
  grouped as in the mockup, counts in mono at the right, the synthetic-data
  label, then the user, role and shift at the bottom.
- **Collapsed** (56 px): toggle, search, add (only for roles that can add
  work), avatar at the bottom. Same as Claude's sidebar: the toggle sits where
  it was, so the hand does not move.
- `<nav aria-label="เมนูหลัก">`; toggle `<button aria-expanded>`; ⌘K / Ctrl+K
  opens search; Esc closes it.

### 4.3 Phone screens (<640 px)

Header: back, title with the work order number in mono, synthetic label.
Content cards on `--bg-page`. Bottom bar: one primary action full width plus at
most one secondary. Touch targets ≥ 44 px, status buttons 46 px tall.

### 4.4 Tablet (640–1023 px)

Desk layout with the sidebar collapsed and list/detail stacked: list first,
detail as its own route.

---

## 5. Components

| Component | Anatomy | Notes |
|---|---|---|
| **WorkOrderCard** | photo 48 · title (1 line, ellipsis) · `#ref` + machine · status pill + priority pill + due · assignee avatar | selected: `--primary-tint` background, 1 px primary border |
| **StatusButtons** | 4 equal buttons, dot + label, 52 px desk / 46 px phone | only real transitions are enabled; disabled ones say why in a tooltip and `aria-describedby` |
| **FieldGrid** | 3 columns desk, 2 phone; label above value | values with units in mono |
| **FilterChips** | pill buttons, selected = primary border and tint; "+ ตัวกรอง" text button | filters are real query params |
| **Tabs** | text tabs, 2 px underline, `role="tablist"` | |
| **Badge / Pill** | 12 px, 3 px radius (badge) or pill (status) | colour from the status table only |
| **StepCard** (phone) | number · instruction · page link · input area · state | isolation steps keep red tint and lock flow |
| **StepRow** (review, desk) | grip (phase 2) · number · text · field type (phase 2) · page chip | read-only in phase 1 |
| **ManualViewer** | toolbar (file name mono, zoom, page n / N) · thumbnails · page · footer (uploaded by, indexed pages, sha256) | page image from `/documents/{id}/pages/{n}`; highlight the cited text |
| **ActivityList** | actor chip · sentence · time (mono) | from real events only |
| **EmptyState** | one sentence of what is missing and what to do | e.g. "ยังไม่มีประวัติงานของเครื่องนี้" |
| **Sparkline / TrendChart** | SVG polyline, threshold line, axis labels, units | only with a real series (PLAN section 2) |

---

## 6. The mark

```html
<svg viewBox="0 0 32 32" aria-hidden="true">
  <path d="M6 4H27L24.5 9.5H12.5V28H6Z" fill="#0B1220"/>
  <path d="M14 13.5H23L20.6 19H14Z" fill="#2563EB"/>
</svg>
```

No background tile (owner's choice). On dark backgrounds the first path is
white and the second `#60A5FA`. Favicon at 32 and 16 px from the same paths.

---

## 7. Words and numbers

- Thai for everything a person reads (ADR-093). Machine IDs, work order refs,
  units and file names stay as they are, in mono.
- Times: `14:41` today, `5 ธ.ค. 14:32` otherwise; relative ("12 นาทีที่แล้ว")
  only in activity lists, with the absolute time in `title`.
- Every number with a unit shows the unit. Every threshold shows its source on
  hover or as a label ("rules.yaml", "คู่มือหน้า 9").
- Never round a safety value. `42 Nm` is `42 Nm`.
