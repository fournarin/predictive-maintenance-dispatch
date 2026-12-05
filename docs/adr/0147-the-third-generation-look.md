# ADR-147: The third-generation look

Written on 2026-12-05. Supersedes in part ADR-133 (one design system), ADR-139
(quieter surfaces) and ADR-140 (one light theme). Keeps ADR-145 (a first visit
reads without a guide) and ADR-146 (what the review screen checks). Decided by
the agent on the owner's delegation (ADR-090), from the brief the owner approved
on 2026-12-05 (`docs/redesign-2026-12/`).

## Context

The owner asked for every screen to look and behave like a maintenance product
people already trust, at the level of MaintainX, with real photographs and real
manual pages, every choice with a reason, safe, and ready for a real plant. The
brief holds approved mockups, a design system, and a map of every mockup element
to the data behind it.

The second-generation screens (ADR-133 to ADR-146) carry rules that came from
trials with people: Looped Thai, 18 px on phones, 56 px targets for gloves, 7:1
text contrast, the isolation flow's prominence. A mockup drawn in a design tool
does not overrule a tested requirement (brief, PLAN section 2).

## Decision

1. **One new set of tokens, `web/app/ui/v3/tokens.css`, scoped under `.v3`.**
   Screens move one at a time; a screen inside `.v3` reads only these tokens,
   and the second-generation tokens in `globals.css` stay until nothing reads
   them. Shared components live in `web/app/ui/v3/`.
2. **A white, quiet work tool where colour means state.** Grey and white carry
   the layout; red, amber, blue and green appear only for a state (ISA-101).
   One filled blue button per view is the next thing to do.
3. **Desk screens get a sidebar and lose the top bar.** The sidebar holds the
   mark, the plant, search, text navigation filtered by the session's role, the
   synthetic-data label and the signed-in person. It collapses to a 56 px rail;
   the state is a cookie read on the server, so the first paint is right.
   Phone screens (`/work*`, `/report`) keep a header with back, title and the
   synthetic-data label, and no sidebar.
4. **The mark is the "F"** from the brief, as the favicon and in the sidebar.
   The product's name in `<title>` and metadata stays `แจ้งซ่อมล่วงหน้า`.
5. **Machine photos are plant data.** A machine in `plant.yaml` may name a
   `photo` (a file in the web app's `public/plant/` folder) and its
   `photo_credit`; a model-level default is allowed under `model_photos`. A
   machine with neither shows no picture, never a drawing. The demo uses the
   three Wikimedia Commons photographs in the brief, shown with "ภาพตัวอย่าง"
   and their credit, under their own licences (`public/plant/ATTRIBUTION.md`).
6. **Every element without data behind it is absent.** Parts, stock, run hours,
   breaks and sensor trends have no source today and are not drawn; the brief's
   PROGRESS file lists each one.

### The conflicts, resolved

| Mockup | Kept instead | Why |
|---|---|---|
| Loopless IBM Plex Sans Thai for all text | **Looped for body text**; loopless only for titles of 18 px and above | Looped was chosen after a trial with Thai readers (ADR-133, REQ-G-06); at title size the loopless face matches the mockup and the loops add nothing a reader needs |
| Body 14 px desk, 15 px phone; labels 12 px | **15 px desk body, 14 px floor, 18 px phone body** | REQ-G-06, from the November trial |
| Touch targets 44-46 px | **56 px on the technician's and the operator's screens** | REQ-T-02: gloves |
| Primary `#2563EB` (5.2:1), labels `#6B7280` (4.5:1 on the page), state text on tints near 4.5:1 | **The same hues, darkened until every text pair meets 7:1** (`#1E45C2`, `#4B5563`, `#991B1B`, `#7F3A0B`, `#125A2B`); the mockup's brighter values stay for dots, lines and the logo, never for text | REQ-G-07 asks 7:1 for body, decision and safety text |
| Input borders `#D1D5DB` (1.5:1) | `#8A919E` (3.2:1) | WCAG 1.4.11 asks 3:1 for the edge of a control |
| Sensor trend charts and 14-day sparklines | The Finding's own values as numbers; the chart component exists and draws only a real series | There is no table of readings (brief, PHASE-2 item 5) |
| Parts, part numbers, stock, store locations | Left out | No inventory data |
| Ranked possible causes with counts | Causes only from the playbook or the cited page; counts only computed from closed orders on the machine | A count must be computed, not typed |
| Editable steps with if/else in review | Phase 1 keeps approve, send back and dismiss | A playbook schema change needs its own ADR |
| 4 lines, 124 stations, 395 machines | The demo keeps `config/plant.yaml`; a scale fixture proves the screens at that size | Scale readiness without lying about the plant |

### Kept from earlier records

From ADR-133: Thai breaks only between words (`lib/thai.ts`); `lucide-react`
icons beside a word, never alone; `react-aria-components` for controls the
platform does not give whole; the synthetic-data label reads `SIGNAL_SOURCE`.
From ADR-139: codes and figures in IBM Plex Mono; motion off under
`prefers-reduced-motion`. From ADR-140: no dark theme. From ADR-145: a heading
on every block, the legend behind one tap, the first-visit guide. From ADR-146:
the review screen's exact-match check and its per-step flags. The isolation
flow, the "not found, ask an engineer" state and every safety callout keep their
behaviour and their prominence.

Replaced: ADR-133's "ink as the only action colour" (now one blue primary),
ADR-139's 12 px corners (now 6 px cards, 4 px controls) and the andon plate as
the job page's header (now a header with the machine's photo and ID).

## Rejected

- **Tailwind or a component kit** (shadcn, MUI). Each is a new dependency
  (ADR-008) and a second vocabulary for the same tokens; CSS custom properties
  and the two libraries already in the app cover every mockup.
- **Keeping the second-generation look and adding a sidebar.** The owner's
  review found it busy: colour carried layout as well as state.
- **Copying the mockups' values exactly.** They fail tested requirements on
  type size, target size and contrast.

## Consequences

- Each screen moves in its own pull request, with its e2e flow and the axe scan
  updated first (ADR-144), so a half-moved app is still a working app.
- `check_config_is_read` covers the new `photo`, `photo_credit` and
  `model_photos` fields like every other.
- The README's screenshots, the demo GIF and `docs/demo.md` are regenerated
  once the screens have moved.

## What would reverse this

A trial in which technicians read the new phone screens worse than the second
generation's would bring back the larger phone layout; the tokens make that a
change of values, not of screens.
