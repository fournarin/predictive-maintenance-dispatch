# Progress

Kept by the agent running [PLAN.md](PLAN.md). Update at the end of every
milestone, in the same PR or a docs PR right after. A session that was cut off
resumes from here.

## For the owner (สรุปสำหรับเจ้าของงาน)

_The agent writes the summary here in Thai when it stops: what is merged, what
was left out and why, what to look at first, and any question that needs the
owner._

## Questions for the owner

_None yet._

## Phase 1

| Milestone | Status | PR | Commit gated | Notes |
|---|---|---|---|---|
| M0 Baseline | done | - | `bc807b0` | Baseline is main at the brief (#206); gates green there before any change. |
| M1 ADR and tokens | merged | #207 → `755446a` | `cbfbd09` (CI green on the same head) | ADR-147; tokens scoped under `.v3`. |
| M2 Components | merged | #209 → `668cbb0` | `6499818`; CI green on head `5b76595` after update-branch | Catalogue page. My local db gate was cut short by another run of mine against the same database, and CI tier 1 ran it green. Two more PRs merged at this stage: #208 → `946994a` (the check reads the queue heading) and #210 → `ca86562` (machine photos as plant data; gated `73b0fd5`, CI green on `dcd19b6`). |
| M3 Desk shell and logo | merged | #211 → `197dcaa` | `4cb5a7f` (CI green on the same head) | Sidebar with a collapse cookie, Ctrl/Cmd+K search, favicon. Review findings fixed before merge. |
| M4 Board | in progress | | | Review done, fixes in. |
| M5 Technician | in progress | | | |
| M6 Report | not started | | | |
| M7 Engineer review | not started | | | |
| M8 Overview and scale fixture | in progress | | | |
| M9 Machine detail and technicians | in progress | API #212 → `7e53fde` | API `e21b6b5`; CI green on head `110de53` | Backend merged (GET /machines/{id}, GET /technicians). Screens on `feat/v3-floor-screens`. |
| M10 Remaining screens, README, GIF | not started | | | |

## Phase 2

| Item | Status | PR | Notes |
|---|---|---|---|
| 1 Measured-value steps | not started | | |
| 2 Conditional steps | not started | | |
| 3 Engineer edits the draft | not started | | |
| 4 Back office, read-only | not started | | |
| 5 Signal history | not started | | |
| 6 Comments | not started | | |

## Left out on purpose (no data source)

_List each mockup element that was not built because nothing backs it, with
the DATA-MAP tag._

| Screen | Element | Why |
|---|---|---|
| Technician | Running job timer | `Ticket` carries no sum of work segments. A clock started by the page would be invented. |
| Technician, steps tab | Time each normal step was done | Normal steps only advance a bookmark (`step_reached`), so no time is recorded per step. Only isolation, verify and restore items have times. |
| Machine detail | Run hours | Nothing records them. |
| Machine detail | Signal trend chart | No signal history is stored (phase 2, item 5). |
| Technicians | Break state | No break is recorded. |
| Technicians | Load percentage per person | No figure is measured as a person's load. |
| Machine detail | Parts tab | No parts data. |
| Desk header | Plant name | Not in `plant.yaml`, and the report never names the company. |
| Board | Rule id beside a condition job | `Ticket` has no rule id field. |

## Log

_One line per event: time, what happened._

- 2026-12-05: M1–M3 merged (#207, #209, #211), with #208 and #210 alongside. M9 backend merged (#212).
