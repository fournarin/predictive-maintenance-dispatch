# PLAN: third-generation screens

Owner's instruction (2026-12-05, translated): *make every screen look and behave
like a real, trustworthy maintenance product at the level of MaintainX, using
real photographs and real manual pages; every decision needs a reason; it must
be safe; it must be ready to scale to a real plant. Do phase 1 completely; if
time remains, continue into phase 2.*

You are running unattended for up to 17 hours. Nobody will answer a question
before morning. Read this file to the end before you change anything.

---

## 0. What "done" means

**Phase 1 is done when all of these hold on `origin/main`:**

1. Every route listed in section 5 renders in the third-generation look defined
   in [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md), matching its mockup in structure
   (layout regions, hierarchy, components), with real data only.
2. Every element that has no data behind it today is **absent**, not faked
   (see [DATA-MAP.md](DATA-MAP.md)). An honest empty state is acceptable; an
   invented number is not.
3. All CI gates in `CLAUDE.md` are green, the Playwright flows in `web/e2e/`
   pass, and the axe scan reports 0 violations on every screen it covers
   (ADR-144). New screens are added to both.
4. `uv run python scripts/rehearse.py --fresh` passes end to end.
5. README screenshots, `docs/images/demo.gif`, `docs/demo.md` and the README's
   limitations are regenerated from the running system and say only true
   things (`.claude/autonomy.md` rule 9).
6. [PROGRESS.md](PROGRESS.md) marks every phase 1 milestone merged, with the PR
   number and the commit hash the gates ran on.

**Phase 2** items are done one at a time, each to the same bar, in the order of
[PHASE-2.md](PHASE-2.md). Phase 2 is optional; phase 1 is not.

---

## 1. Rules that override everything below

These come from `CLAUDE.md` and `.claude/autonomy.md`. Breaking one is worse
than finishing late.

1. **Never** push to `main`, force-push, rewrite history, move or delete a tag
   (`submission-2026-11`, `v1.0.0`, `archive/*`), edit an existing ADR, or
   delete a file nothing asked you to delete.
2. **One worktree per milestone**: `git worktree add ../is-<topic> -b feat/<topic> origin/main`.
   Never switch branches in the main checkout; another session may be using it.
3. **One PR per milestone**, conventional-commit title, squash-merge with
   `gh pr merge <n> --squash --delete-branch` only when CI is green on the
   pushed commit. If merging is refused, leave the PR open, log it in
   PROGRESS.md, and continue with work that does not depend on it.
4. **No Claude attribution** in commit messages or PR bodies (owner's standing
   preference). No `Co-Authored-By`, no "Generated with" lines.
5. **No new dependency without an ADR** (ADR-008). Prefer none: CSS custom
   properties, the existing `react-aria-components`, `lucide-react` and
   `next/font` are enough for everything in the mockups. No Tailwind, no
   component kit, no chart library: the charts in the mockups are plain SVG.
6. **Runtime stays deterministic** (ADR-003). Nothing in this redesign may call
   a language model at request time.
7. **Every constant has a source** (autonomy rule 8): a manual page, a config
   file, a measurement, or an ADR. A safety-relevant value (torque, lockout
   point, threshold) shown on screen must come from the playbook snapshot or
   config, never from a literal in a component.
8. **No fabricated data on screen.** The mockups contain invented names, parts
   stock, sensor histories and percentages. Do not copy them. Use what the API
   returns; where nothing exists, leave the element out and record it in
   PROGRESS.md as a phase 2 candidate.
9. **The synthetic-data banner stays on every screen** ("ข้อมูลจำลอง"). In the
   new layout it moves into the sidebar on desk screens and stays in the
   header on phone screens (see DESIGN-SYSTEM.md 4.1).
10. **Network**: only package registries and GitHub. Plant documents are under
    NDA and nothing leaves the machine. Photos are already in
    `docs/redesign-2026-12/assets/photos/`; do not download others.
11. **Databases**: destructive commands only against `pdm_test` and
    `pdm_web_check`. Never drop or truncate anything else.
12. **Safety of the people using it**: lockout/tagout steps, energy isolation
    and "not found, ask an engineer" states keep their current behaviour and
    prominence (ADR-003, invariants). A visual change that makes an isolation
    step less prominent is a regression even if it looks better.

---

## 2. Conflicts between the mockups and the repository, resolved

Decide nothing silently. These are already decided:

| Conflict | Resolution | Why |
|---|---|---|
| Mockups use loopless IBM Plex Sans Thai; `docs/design/REQUIREMENTS.md` and ADR-133 chose **IBM Plex Sans Thai Looped** for body text | Keep **Looped** for Thai body text on all screens. Use IBM Plex Sans Thai (loopless) only for headings 18 px and above if it reads better there; decide in the ADR with a screenshot comparison | The requirement was set by the owner after an outside trial with Thai readers; a mockup made in a design tool does not overrule a tested requirement |
| Mockups show sensor trend charts and 14-day sparklines | Build the chart component, show it only where a reading history exists. There is no signal-history table today (section 6), so on phase 1 screens show the **Finding's own values** (reading, threshold, rate, ETA ± error) as numbers, not a chart | No invented curves (rule 8) |
| Mockups show parts stock, part numbers, store locations | Leave out. No inventory data exists | Rule 8 |
| Mockups show "possible causes ranked" with counts like 3/4 | Show causes only if they are in the playbook snapshot or the cited manual page text; show "เคยเกิดกับเครื่องนี้" counts only from closed work orders on the same machine | Counts must be computed, not typed |
| Mockups show editable steps with if/else in the review screen | Phase 2 (playbook schema change). Phase 1 restyles review with the current approve / send back / dismiss semantics and the manual viewer | Contract change needs its own ADR and tests |
| Mockups show a technicians page and a back office | `/technicians` is phase 1 **only as far as** `technician`, `shift_assignment`, `account` and active work orders support it (read-only). Back office editing is phase 2 | Read-only views of real tables are safe; editing config is a design decision |
| Mockups use the logo "F" | Use it for the favicon and the sidebar mark. Keep the product name `แจ้งซ่อมล่วงหน้า` in `<title>` and metadata | The owner chose the mark; the name is in the report |
| Mockups show 4 lines, 124 stations, 395 machines | `config/plant.yaml` has 1 line and 7 machines. Build every list and grid to handle the large case (section 7) and prove it with a fixture; the demo keeps the real config | Scale readiness without lying about the plant |
| Machine photos are FANUC robots photographed elsewhere | Allowed as **demo photos** with visible attribution and the word "ภาพตัวอย่าง". Real photos load per machine from plant data (section 7) | The owner asked for real photos; these are real, just not of this plant |

If you meet a conflict not listed here, take the reading that is cheapest to
reverse, write it into the milestone's ADR, and log it in PROGRESS.md.

---

## 3. How to work each milestone

1. Re-read the relevant section of DATA-MAP.md and open the mockup HTML in
   Playwright to see it (`file://…/docs/redesign-2026-12/mockups/<name>.html`).
2. Read the current implementation and its tests before writing anything. The
   second-generation code (`web/app/ui/v2/`, `globals.css`, `board.css`) holds
   rules that came from a real trial; keep the behaviour, change the look.
3. Write or update the e2e flow and the axe scan for the screen first.
4. Build. Small components, shared through `web/app/ui/v3/` (section 4).
5. Run every gate in `CLAUDE.md` on a clean tree. For `web/`:
   `(cd web && npm run lint && npm test && npm run build)` and the Playwright
   suites.
6. Take before/after screenshots at 1440×900 and 390×844 with the seeded demo
   and put them in the PR body.
7. **Independent review**: spawn a fresh subagent that has not seen your work.
   Give it the mockup PNG, your screenshot, DESIGN-SYSTEM.md and this section,
   and ask for a list of differences in structure, hierarchy, spacing and
   colour, and any rule broken. Fix what it finds or record why not. This is
   how the second-generation screens were reviewed (docs/design/review/).
8. Merge when green. Update PROGRESS.md in the same PR or a follow-up docs PR.

**Effort.** Use your strongest model at high effort for design and code. Use
fast subagents (Explore) for broad searches. Do not spend effort on documents
about process; ADRs record decisions only (autonomy rule 7).

---

## 4. Milestones, phase 1

Do them in this order. Each is one PR unless noted.

### M0. Baseline (no PR, ~30 min)
- Run every gate and `scripts/rehearse.py --fresh` on `origin/main`. If
  anything is red before you start, fix that first in its own PR.
- Screenshot every current route at both sizes into a scratch folder; these are
  the "before" pictures for PR bodies and the report.
- Create PROGRESS.md entries for M1–M10 if they are missing.

### M1. ADR and design tokens
- Write the ADR "third-generation look" (next free number; check open PR
  branches too). Content: decision, the conflicts table from section 2, what is
  kept from ADR-133/139/145/146, rejected alternatives (Tailwind, a component
  kit, keeping v2), consequences.
- Add `web/app/ui/v3/tokens.css` with every token in DESIGN-SYSTEM.md 2–3.
  Import once in `layout.tsx`. Do not delete v2 yet; screens move one by one.
- Update `layout.tsx` fonts per section 2 (Looped body, Plex Mono for codes).
- Acceptance: build passes; a token page at `/ui` (dev only, or behind the
  existing pattern if there is one) shows colours, type scale and spacing.

### M2. Components
Build in `web/app/ui/v3/`, each with a unit test where it has logic:
`Sidebar` (desk navigation, collapsible, section 4.2 of DESIGN-SYSTEM),
`PageHeader`, `FilterChips`, `Tabs`, `StatusButtons`, `Badge`, `Pill`,
`WorkOrderCard`, `FieldGrid`, `ActivityList`, `ManualViewer`, `StepField`
(phone procedure step), `EmptyState`, `Sparkline` (SVG, used only with real
series), `Avatar` (initials only; no photos of people).
- Keyboard: every interactive element reachable and visible on focus; sidebar
  toggle is a `<button>` with `aria-expanded` and `aria-controls`.
- Acceptance: all components rendered on the `/ui` page; axe clean.

### M3. Desk shell and logo
- Desk screens (`/board`, `/overview`, `/review*`, `/gaps`, `/loops`, `/notes`,
  `/machines/*`, `/technicians`) get the sidebar and lose the top bar.
- Collapse state persists per browser (cookie read on the server, so the first
  paint is right; no flash). Default: expanded at ≥1280 px, collapsed below.
- Phone screens (`/work*`, `/report`) keep a header with back and title; no
  sidebar.
- Favicon and sidebar mark: the F (SVG in DESIGN-SYSTEM.md 6).
- Role-aware navigation: show only routes the signed-in role may open (use the
  session role the app already has; do not invent permissions).
- **Sign-in screen** per [SIGN-IN.md](SIGN-IN.md) (added by the owner after the
  brief was merged). If M3 is already merged, do it as its own PR next.
- Acceptance: e2e for collapse/expand and keyboard toggle; existing flows pass.

### M4. Shift lead's board (`/board`)
Mockups: `board.html`, `board-playbook.html`. Data: DATA-MAP.md §1.
- List + detail layout, filter chips, tabs ต้องทำ / กำลังซ่อม / เสร็จแล้ว.
- Detail: status buttons mapped to real transitions only (confirm proposal,
  hold, etc. as the API allows); fields; assignee with the proposal's reason;
  "ทำไมอยู่บนสุด" from `priority_reason`; description from `reason`.
- Playbook tab from `playbook_snapshot`: steps, page citations, approver,
  revision, warning if `playbook_warning`.
- Repair context: only items DATA-MAP marks P1.
- "+ เพิ่มงานเอง" opens the manual work order path that exists (ADR-122).
- Acceptance: board e2e updated; confirm still one action; nothing invented.

### M5. Technician (`/work`, `/work/[ref]`)
Mockup: `technician-job.html`. Data: DATA-MAP.md §2.
- Header, priority, the four status buttons mapped to accept / start /
  progress / handover / close as the API defines them; a button that has no
  transition from the current state is disabled with a reason, not hidden.
- Steps as cards: checkbox steps confirm through
  `/work-orders/{ref}/steps/{step}/confirm`; isolation steps keep their lock
  flow and red emphasis; each step links to its cited page in the manual
  viewer. **Number and pass/fail fields are phase 2**: render steps as checkbox
  steps until the playbook carries a field type.
- Tabs รายละเอียด / ขั้นตอน / ประวัติ (history from finished orders on the same
  machine). No อะไหล่ tab (no data).
- `/work` (my jobs): current job card, queue, finished today.
- Acceptance: technician e2e (accept → steps → close, handover) passes on a
  390×844 viewport; touch targets ≥ 44 px; torque and lock values come from the
  snapshot.

### M6. Operator report (`/report`)
Mockup: `report.html`. Data: DATA-MAP.md §3. Photo upload already exists
(`work_order_photo`); keep its limits. Acceptance: report e2e passes; the
"not an emergency channel" line stays visible.

### M7. Engineer review (`/review`, `/review/[proposalId]`)
Mockups: `review.html`, `review-library.html`. Data: DATA-MAP.md §4.
- Library = queue plus approved playbooks if the API exposes them; otherwise
  the queue only, and log the gap.
- Detail: steps on the left in the builder's visual style (read-only in phase
  1), the manual viewer on the right with page thumbnails and the cited text
  highlighted. Highlight by the exact text match ADR-146 already performs; use
  text-layer positions only if `document_page` stores them (check; if not,
  phase 2).
- Approve / send back / dismiss keep their semantics and confirmations.
- Acceptance: review e2e and ADR-146's checks still pass.

### M8. Overview (`/overview`)
Mockup: `overview.html`. Data: DATA-MAP.md §5.
- KPI row, station grid by line (lamps), "ต้องดูก่อน" list from health and
  open orders, technician workload from proposals, assignments and work
  segments if they cover the shift; otherwise a list, not a Gantt.
- Load gauge shows `load_ratio` against `policy.yaml` `load.light_below` and
  `load.heavy_at_or_above`, read from config, labelled with the mode the
  dispatcher is actually in.
- Acceptance: renders the 1-line demo and the large fixture (section 7).

### M9. Machine detail (`/machines/[id]`) and technicians (`/technicians`)
Mockups: `machine.html`, `technicians.html`. Read-only, existing data only
(DATA-MAP.md §6–7). Link to them from the board, overview and sidebar.

### M10. Remaining engineer screens, README, GIF
- `/gaps`, `/loops`, `/notes` in the v3 look (they have no mockup: use the
  library table pattern).
- Remove v2-only CSS that nothing imports any more (search before deleting;
  rule 1).
- Regenerate README screenshots and `docs/images/demo.gif` from the running
  seeded system with the same captioning approach as PR #202; update
  `docs/demo.md`, README limitations, `docs/design/TRACEABILITY.md` if a
  requirement's status changed.
- Run `rehearse.py --fresh`. Then mark phase 1 done in PROGRESS.md.

---

## 5. Routes in scope

`/board`, `/work`, `/work/[ref]`, `/report`, `/review`, `/review/[proposalId]`,
`/overview` (and its action routes), `/manual/[documentId]`, `/gaps`, `/loops`,
`/notes`, `/sign-in`, `/unreachable`, error and not-found pages, plus new
`/machines/[id]` and `/technicians`. `/sign-in` follows SIGN-IN.md; error pages
take the tokens and type only; no sidebar.

---

## 6. What exists to build on (surveyed 2026-12-05)

- API routes: `src/pdm/api/*.py` (work orders, dispatch proposals and round,
  documents and pages, line lamps, overview health/line/gaps, machines,
  playbooks queue, locks, loops, sessions, work-order photos).
- Tables include `work_order`, `dispatch_proposal`, `finding`, `playbook`,
  `playbook_proposal`, `document`, `document_page`, `step_confirmation`,
  `work_step_reached`, `lock_record`, `technician`, `shift_assignment`,
  `work_order_photo`, `pm_task`. **There is no table of signal readings**, so
  trend charts have nothing to draw in phase 1.
- Web: Next.js app in `web/app`, helpers in `web/lib`, second-generation
  components in `web/app/ui/v2`, e2e in `web/e2e` (`a11y`, `board`, `report`,
  `technician`), fonts via `next/font` (self-hosted at build, works offline).
- Design history: `docs/design/` (107 requirements, review notes). Read
  `REQUIREMENTS.md` before each screen; it is the tested baseline.

---

## 7. Ready for a real plant

The owner asked for this explicitly. Phase 1 must show it, not claim it.

1. **Everything comes from data.** Lines, stations, machines, technicians and
   shifts come from config and tables. No screen hard-codes a station count, a
   machine name or a person.
2. **Scale fixture.** Add `fixtures/plants/body-shop-4-lines.yaml` (4 lines,
   ~120 stations, ~400 machines, 12 technicians across 3 shifts), loadable by
   the same loader as `config/plant.yaml`. Add a test that renders `/overview`
   and `/board` against it and asserts: no horizontal scroll at 1440 px, the
   station grid wraps, lists paginate or virtualise beyond 50 rows, and first
   render of `/overview` stays under a budget you measure and write down.
   This is a fixture for tests and screenshots only; the demo keeps the real
   config.
3. **Machine photos are data.** Add an optional `photo` per machine (or per
   model with per-machine override) resolved from the plant data folder, with
   an attribution string. Missing photo → no picture, not a placeholder
   drawing. The demo photos in `assets/photos/` are copied into the web app's
   public folder with `ATTRIBUTION.md` and shown with "ภาพตัวอย่าง" and the
   credit on hover/caption. This touches config, so it needs a line in the M1
   ADR and `check_config_is_read` must still pass.
4. **Offline.** No screen may load anything from the internet at runtime
   (fonts via next/font, icons inline, no CDN).
5. **Roles.** Navigation and actions follow the role in the session. A
   technician never sees approve buttons; an operator sees only `/report`.

---

## 8. Time budget and checkpoints

Rough plan for 17 hours; adjust, but log the adjustment:

| Hours | Work |
|---|---|
| 0–1 | M0 baseline, M1 ADR and tokens |
| 1–3 | M2 components, M3 shell |
| 3–6 | M4 board, M5 technician |
| 6–7 | M6 report |
| 7–9 | M7 review |
| 9–11 | M8 overview with the scale fixture |
| 11–12 | M9 machine and technicians |
| 12–14 | M10 remaining screens, screenshots, GIF, rehearse |
| 14–17 | Phase 2 in PHASE-2.md order |

At the end of every milestone: PROGRESS.md updated and pushed. If your session
is cut off (usage limit, sleep, crash), the next session runs
`claude --continue` and resumes from PROGRESS.md.

---

## 9. Stop rules

Stop the current milestone, log why in PROGRESS.md, and move to the next
independent one when:

- the same CI gate fails three times on the same cause;
- the change would need a safety-relevant constant with no source;
- the change would need a contract or schema change not covered here.

Stop the whole run when phase 1 is merged and the next phase 2 item would need
a decision only the owner can make; write that decision as a question at the
top of PROGRESS.md.

---

## 10. The report at the end

Write a short summary at the top of PROGRESS.md for the owner, in Thai:
what is merged (with links), what was left out and why, what the owner should
look at first, and any question that needs them.
