# Progress

Kept by the agent running [PLAN.md](PLAN.md). Update at the end of every
milestone, in the same PR or a docs PR right after. A session that was cut off
resumes from here.

## For the owner (สรุปสำหรับเจ้าของงาน)

_The agent writes the summary here in Thai when it stops: what is merged, what
was left out and why, what to look at first, and any question that needs the
owner._

## Where the run stopped (2026-12-07, paused at the owner's request)

The run paused mid phase 2 and resumed on 2026-12-22. Merged so far: phase 1 (M0–M10) and phase 2 items 1–6 (#224, #225, #226, #227, #228, #229).

- **Item 4, settings** merged in #227: step 1 (read-only) and step 2 (edit a checked copy, ADR-154).
- **Item 5, signal history** merged in #228. It was rebuilt from main on 2026-12-22, not from the local `13cbba3`, and it carries the five review fixes: the band on the readings' clock (`eta_on_chart`), a dot for a lone reading, one statement for span and buckets, the far-future note in ADR-152, one DELETE for the prune.
- **Item 6, comments** merged in #229, rebuilt from main on 2026-12-22 rather than from the local work-in-progress `06e7b23`: tests, the board's activity list, the technician screen and ADR-153 included.
- **Not written yet:** the Thai summary for the owner at the top of this file.

## Questions for the owner

1. **Free about 20 GB, then run `uv run python scripts/rehearse.py --fresh`.** PLAN 0.4 asks for it, and it was started on the M10 branch on 2026-12-07. The image rebuild did not come from cache (the images and the build cache each grew by about 4 GB), and free space fell from 13 GB to 2 GB before the rehearsal image itself was rebuilt. It was stopped there, before Docker met a full disk (that broke Docker Desktop on 2026-12-05). Instead, every screen was verified on the same code without Docker: the e2e suite with axe, the five screen checks `rehearse.py` runs before the content path (sign-in, technicians, review, overview, reporting a fault), and every CI gate (see each PR). The content-path check is the one screen check that needs Qdrant and the authoring worker, so it has not run on the third-generation screens. The other Docker images on this machine (ollama 7.3 GB, n8n) belong to other projects and were left alone.

2. **How should settings be edited from a screen (PHASE-2 item 4, step 2)?** ADR-151 sets out two ways. (A) The screen edits a copy, validates it with the same loader and hands a new YAML revision to an engineer to apply and restart. (B) Settings move to the database with YAML as an export. The agent recommends A because a typed threshold then never goes live without a person applying a reviewed file. Nothing for editing is built until you choose. **Answered on 2026-12-22:** the owner left the choice to the agent, which took A (ADR-154).

## Phase 1

| Milestone | Status | PR | Commit gated | Notes |
|---|---|---|---|---|
| M0 Baseline | done | - | `bc807b0` | Baseline is main at the brief (#206); gates green there before any change. |
| M1 ADR and tokens | merged | #207 → `755446a` | `cbfbd09` (CI green on the same head) | ADR-147; tokens scoped under `.v3`. |
| M2 Components | merged | #209 → `668cbb0` | `6499818`; CI green on head `5b76595` after update-branch | Catalogue page. My local db gate was cut short by another run of mine against the same database, and CI tier 1 ran it green. Two more PRs merged at this stage: #208 → `946994a` (the check reads the queue heading) and #210 → `ca86562` (machine photos as plant data; gated `73b0fd5`, CI green on `dcd19b6`). |
| M3 Desk shell and logo | merged | #211 → `197dcaa` | `4cb5a7f` (CI green on the same head) | Sidebar with a collapse cookie, Ctrl/Cmd+K search, favicon. Review findings fixed before merge. |
| Sign-in screen (SIGN-IN.md) | merged | #216 → `1148fb6` | `a0e9d66` (CI green on the same head) | Added by the owner after the brief (#213). SSO, sign-up, remember-me and password reset left out (ADR-024). |
| M4 Board | merged | #215 → `0b9733c` | `dd45e07`; CI green on head `1cdb4eb` after update-branch | List and detail, tabs from proposals, active and finished orders, playbook tab from the snapshot. Review findings fixed before merge. |
| M5 Technician | merged | #217 → `793f41f` | `dd3c050`; CI green on head `ad9f9f8` after update-branch | Phone frame, status buttons with reasons, isolation steps keep their lock flow. Review: hazard steps named as hazards, safety callouts above the tabs, 56 px targets. |
| M6 Report | merged | #218 → `10361fe` | `037e977` (CI green on the same head) | The machine's photo with its credit, a way to pick the machine again. Review fixed a caption at 2.3:1 contrast. |
| M7 Engineer review | merged | #219 → `6c20496` | `f48e7e8` (CI green on the same head) | Steps as read-only cards beside the manual viewer; the exact-match highlight of ADR-146. |
| M8 Overview and scale fixture | merged | #222 → `a4eee02` | `099a024` (full suite); head `b61c511` added only this file, CI green on it | KPI row, load gauge with the `policy.yaml` bands (now in the `/overview/line` response), station grid wrapping by line, ต้องดูก่อน capped at 50 rows. Fixture `fixtures/plants/body-shop-4-lines.yaml` (4 lines, 120 stations, 400 machines, 12 technicians). Measured 2026-12-07 on the development machine with `web/measure/scale.spec.ts`: `/overview` median 292 ms over 10 loads (each load 188–491 ms), budget 1000 ms; the first line wraps onto 7 rows; the board shows at most 100 cards (two piles of 50) at 150 open jobs; no sideways scroll on `/overview`, `/board`, `/machines` or `/technicians` at 1440 px. |
| M9 Machine detail and technicians | merged | API #212 → `7e53fde`; screens #220 → `f4d9639` | API `e21b6b5`, CI green on head `110de53`; screens `48c170f` (CI green on the same head) | `/machines`, `/machines/[id]` and `/technicians`, read-only. The board's machine field links to the machine. |
| M10 Remaining screens, README, GIF | merged | #223 | `bbdeef4` (squash of `672efdd`, CI green) | `/gaps`, `/loops`, `/notes` in the library table pattern; v1/v2 rules nothing uses removed; README pictures and `docs/images/demo.gif` regenerated from the running system; `docs/demo.md`, README limitations and `docs/design/TRACEABILITY.md` (now 57 of 107 built) updated. Not built: filters on `/notes` (REQ-E-11; the data exists, so this is unfinished work, not a missing source). Also: a normal station on the overview is grey (DESIGN-SYSTEM 1, REQ-L-01), a long station name no longer runs over the clock in the phone header, and the board's reading says which side of the threshold is normal in Thai. **`rehearse.py --fresh` was not completed**: see the question for the owner. |

## Phase 2

| Item | Status | PR | Notes |
|---|---|---|---|
| 1 Measured-value steps | merged | #224 (`49ec0cb`) | ADR-148. A step may carry a `number` or `pass_fail` field, its unit and limits read from the step's own words with the quoted source kept (`pdm.playbooks.fields`); the engineer sees and approves it on the review card. Values go to an append-only `step_reading`, out of spec computed by the server; the API refuses to move past a step with no value, and the phone shows why. Closing as "fixed" is refused while a measured step has no value. The approver can correct a range by rewording the step (the range is read again from the new words) or mark it "not a measurement". Values show on the board's job and on the machine page, and a worked job says which measured steps have no value. Acceptance e2e `web/e2e/measured.spec.ts`: 7.5 against 4–6 mm is out of spec, re-measured 5 is in spec, both rows kept, visible after close. |
| 2 Conditional steps | merged | #225 (`ae59efd`) | ADR-149. A step may apply only when an earlier measured value is out of spec (or in spec), quoting the manual's words for it ("If deflection is outside that range"); the drafter reads it strictly from the start of the step, the review card shows it. The next step is a pure function of the snapshot and the values (`pdm.playbooks.route`): a skipped step says why, a step whose value is not recorded is done, a "measure again" step loops back at most `safety.measure_attempts` (3, the agent's assumption in `policy.yaml`) recordings and then sends the technician to an engineer with the way on kept. Energy and wait steps are never conditional; an approval that would break a condition is refused before the draft leaves the queue. E2E walks both branches on the seeded belt job. |
| 3 Engineer edits the draft | merged | #226 (`e817f0c`) | ADR-150. Besides rewording (ADR-064) the approver sets what each step records - none, pass/fail, or a range read from words they quote out of the step (a typed figure is refused) - and every field and condition change is kept before and after on the proposal (`step_changes`, migration 0027). A reworded step is checked against its cited page before approval; when its words are not there the screen holds the approval until the approver ticks for exactly those steps, and the confirmation is recorded (`off_page`). A reworded step's condition is read again from its new words. An approval that breaks a condition or an energy mark is refused with the draft kept. Not done, on purpose: reordering, adding or removing steps (the manual's order is the source; such a draft is sent back). |
| 4 Back office, read-only | merged | #227 | ADR-151. Step 1: `/settings/plant`, `/settings/rules`, `/settings/policy` (engineer and shift lead) show the tables the system resolved from each YAML file, then the whole file with its provenance comments, a "download as YAML" pill and pills between the files. A report at the top runs the loader again on the files on disk and says whether they still match what is running (a change takes effect on restart). Nothing on these screens writes. Technicians and their skills stay on `/technicians`. Step 2 (ADR-154, option A): `/settings/{section}/edit` edits a copy as text; the API runs the loader on a scratch directory, lists every changed value and marks safety changes, warns when the file changed underneath, and lets only a valid file download. Nothing writes to `config/`; an engineer applies the file and restarts. |
| 5 Signal history | merged | #228 | ADR-152. `signal_reading` (migration 0028), written by the runtime tick in its own transaction and trimmed per series to `history.keep_hours` (24) of source time. `history.series` averages the window into `chart_points` (96) buckets, a bucket with no reading is null. The machine page draws each watched quantity with the rule's threshold dashed and an open forecast's ETA ± `eta_confidence` as a band. Storage bound tested with a day of minute readings through a six-hour window. |
| 6 Comments | merged | #229 | ADR-153. `work_order_comment` (migration 0029), append-only by trigger. `POST /work-orders/{ref}/comments` for technicians, shift leads and engineers while the job is open, 1 to 1000 characters; the ticket carries them oldest first under the writer's name. Shown in the board's activity list and in a section on the technician's job screen, each with a form. |

## Left out on purpose (no data source)

_List each mockup element that was not built because nothing backs it, with
the DATA-MAP tag._

| Screen | Element | Why |
|---|---|---|
| Technician | Running job timer | `Ticket` carries no sum of work segments. A clock started by the page would be invented. |
| Technician, steps tab | Time each normal step was done | Normal steps only advance a bookmark (`step_reached`), so no time is recorded per step. Only isolation, verify and restore items have times. |
| Machine detail | Run hours | Nothing records them. |
| Technicians | Break state | No break is recorded. |
| Technicians | Load percentage per person | No figure is measured as a person's load. |
| Machine detail | Parts tab | No parts data. |
| Desk header | Plant name | Not in `plant.yaml`, and the report never names the company. |
| Board | Rule id beside a condition job | `Ticket` has no rule id field. |
| Engineer review | Page images in the thumbnails | The API stores page text, not page images; rasterising a PDF needs a new dependency (ADR-008). The strip shows page numbers. |
| Engineer review | Library of approved playbooks | No route lists approved playbooks; only `/playbooks/queue`. |
| Overview | Technician workload as a Gantt | The round does not place jobs over time, so there is nothing to draw a timeline from. The crew is a list. |

## Log

_One line per event: time, what happened._

- 2026-12-05: M1–M3 merged (#207, #209, #211), with #208 and #210 alongside. M9 backend merged (#212).
- 2026-12-06: M4 (#215), the sign-in screen (#216), M5 (#217), M6 (#218) and M7 (#219) merged. The session stopped at its usage limit with M8, M9 screens and M10 committed in worktrees, unpushed.
- 2026-12-07: a new session resumed from this file. It rebased M9, M8 and M10 onto main (one conflict in `e2e/a11y.spec.ts`, where both sides were kept) and merged the M9 screens (#220).
- 2026-12-07: PROGRESS through M9 (#221). M8 merged (#222). M10: `rehearse.py --fresh` stopped at 2 GB free (question 1); README pictures and GIF made from the non-Docker stack.
- 2026-12-07: M10 merged (#223). Phase 2 item 1 (measured-value steps) opened.
- 2026-12-07: item 1 merged (#224) after its review (parser, approval, closing). Item 2 (conditional steps) opened.
- 2026-12-07: item 2 merged (#225) after its review (approval claimed too early, skipped waits, loose conditions, loops without a new value). Item 3 (engineer edits) opened.
- 2026-12-07: item 3 merged (#226) after its review (a quote cut out of a figure, the review timer, a tick for steps it never named, conditions on rewording). Item 4 step 1 (settings, read-only) opened; step 2 waits for the owner.
- 2026-12-22: the owner left question 2 to the agent; option A taken (ADR-154). Item 4 step 2 opened as a draft PR on top of step 1.
- 2026-12-22: item 4 steps 1 and 2 merged (#227). Item 5 (signal history) merged (#228).
- 2026-12-22: item 6 (comments) merged (#229). Phase 2 is done.
