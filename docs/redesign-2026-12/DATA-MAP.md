# Data map: what backs each element of the mockups

Legend:

- **P1** exists today in an API response or table; build it.
- **P1·d** derivable from existing data with a query or a pure function; build
  it with a test for the derivation.
- **P2** needs backend work; leave it out of phase 1 and see PHASE-2.md.
- **OUT** no source exists or is planned; never show it.

Field names below are from `docs/contracts.md` and the route list in
`src/pdm/api/`. Confirm each against the code before using it; if a name
differs, the code wins and you fix this file in the same PR.

---

## 1. Shift lead's board, `/board` (mockups: board, board-playbook)

| Element | Source | Tag |
|---|---|---|
| List of work orders awaiting confirmation | `GET /dispatch/proposals` joined with the work orders they place | P1 |
| Tabs ต้องทำ / กำลังซ่อม / เสร็จแล้ว with counts | proposals; `GET /work-orders/active`; `GET /work-orders/finished` (this shift) | P1 |
| Card photo | machine photo from plant data (PLAN section 7) | P1 after M1 config change |
| Card title, `#ref`, machine, station | work order `reason`/title, ref, `machine_id`, station from plant config | P1 |
| Priority pill | `severity` (+ `finding_kind` for predicted) | P1 |
| Due / "ตอนนี้" / "ก่อน 16:20" | `eta` for predicted; over threshold → ตอนนี้; PM due date from `pm_task` | P1 |
| Assignee avatar | proposal's proposed technician (initials) | P1 |
| Filter chips (assignee, priority, line, status, due) | client-side over the loaded list; line from plant config | P1 |
| View switch รายการ / ปฏิทิน / ภาระงาน | list only in phase 1; workload view → reuse the overview's workload component if M8 builds it; calendar | P1 / P2 |
| Detail status buttons | proposal confirm; hold/override (`work_order_override`) if the API exposes it; others disabled with reason | P1 |
| ความสำคัญ, กำหนดเสร็จ, ที่มา, เครื่อง, สถานที่, ค่าที่อ่านได้ | `severity`; `eta`/`eta_confidence`; `origin` + rule id from the Finding (`finding_ref`); machine; station; reading and threshold from the Finding | P1 |
| "ถ้ารอเสียราว N คัน" | the downtime term the scheduler already computes (station buffer, takt) if exposed in `priority_reason`; otherwise leave out | P1 if exposed, else P2 |
| Assignee box "ระบบเสนอ… ภาระ 88%" | proposal reason; the load % only if the round exposes per-technician load | P1 / P1·d |
| คำอธิบาย | `reason` (why the job exists) and `priority_reason` (why it is ranked here); keep the two separate (ADR-005, ADR-041) | P1 |
| Playbook card and tab | `playbook_snapshot` (steps, per-step page, approval, revision), `playbook_warning` | P1 |
| ข้อมูลประกอบการซ่อม: possible causes | only text present in the snapshot or the cited page; no ranking counts unless computed | P1 (text) / P1·d (counts from closed orders) |
| Same machine history | `GET /work-orders/finished` filtered by `machine_id` (closing notes, outcome, actual minutes) | P1·d |
| "seen N times" | via `finding_ref` (the technician screen already reads it) | P1 |
| 14-day fan speed sparkline, cabinet temperature | no signal-history table | P2 |
| Spare part, part number, stock, store location | no inventory data | OUT |
| Activity list | creation from Finding, proposal round time, confirmations, accept/start/close events if stored | P1 / P1·d |
| Comment box | no comment entity; `handover_note` is the closest | P2 |
| "+ เพิ่มงานเอง" | manual work order creation (ADR-122, `POST /work-orders`) | P1 |

## 2. Technician, `/work` and `/work/[ref]` (mockup: technician-job)

| Element | Source | Tag |
|---|---|---|
| My jobs list, current job, queue | `GET /work-orders/mine` | P1 |
| Header ref, priority, ETA, title | work order | P1 |
| Status buttons เปิด / พักไว้ / กำลังทำ / เสร็จ | `accept`, `start`, `progress`, `handover`, `close` endpoints; map by the work order `status` machine | P1 |
| Timer | sum of `work_segments` (not close minus start; ADR-025) | P1·d |
| Machine row with photo | plant data | P1 after M1 |
| Steps with page links | `playbook_snapshot`; links to `/manual/[documentId]?page=n` | P1 |
| Checkbox confirm with time | `POST …/steps/{step}/confirm`, `step_confirmation` | P1 |
| Isolation/lockout steps | existing lock flow (`lock_record`, `GET /locks/mine`) | P1 |
| Number field with spec range, pass/flag/fail field | playbook steps have no field type | P2 |
| Out-of-spec message and branch to step 4 | conditional steps | P2 |
| Tabs: รายละเอียด, ขั้นตอน, ประวัติ | details from the order; history from finished orders on the machine | P1 / P1·d |
| Tab อะไหล่ | no parts data | OUT |
| Close-out: outcome, feedback, handover note | `close` / `handover` payloads (`outcome`, `technician_feedback`, `handover_note`) | P1 |
| "ทำข้อนี้ไม่ได้" | handover with reason, or the "no approved steps" path; whichever the API supports | P1 |
| Photos after repair | `work_order_photo` if the close flow accepts one; otherwise P2 | P1 / P2 |

## 3. Operator report, `/report` (mockup: report)

| Element | Source | Tag |
|---|---|---|
| Station/machine picker | plant config | P1 |
| Symptom choices, still running yes/no, urgency | existing report form fields (ADR-122) | P1 |
| Photo attach (take photo, gallery, up to N) | `work_order_photo`, existing limits | P1 |
| "not an emergency channel" line | existing copy | P1 |
| Reports I made | `GET /work-orders/reported` | P1 |

## 4. Engineer review, `/review` and `/review/[proposalId]` (mockups: review, review-library)

| Element | Source | Tag |
|---|---|---|
| Queue with counts | `GET /playbooks/queue` | P1 |
| Library of approved playbooks with revision, approver, usage count | approved playbooks if an endpoint exists; usage count = orders whose snapshot came from it | P1 / P1·d / P2 if no endpoint |
| Draft steps with page chips | `GET /playbooks/queue/{id}` | P1 |
| Per-step "text found on page" check | ADR-146's exact-match check | P1 |
| Approve / send back / dismiss | existing POST routes | P1 |
| Edit step text, reorder, field type, if/else conditions | playbook schema change | P2 |
| Manual viewer: file name, page n/N, thumbnails, page image | `GET /documents/{id}`, `GET /documents/{id}/pages/{n}` | P1 |
| Highlight at the cited text's position | `document_page` text positions if stored; otherwise highlight the matched quote below the page | P1 if stored, else P2 |
| Footer: uploaded by, pages indexed, sha256 | `document` row (content-addressed storage stores the hash) | P1 |

## 5. Overview, `/overview` (mockup: overview)

| Element | Source | Tag |
|---|---|---|
| KPI: machines watched, over threshold, predicted within N h, open orders, technicians free/on shift | plant config count; Findings; active orders; `shift_assignment` + active segments | P1·d |
| Station grid by line with state colour | `GET /line/lamps`, `GET /overview/line` | P1 |
| "ต้องดูก่อน" list | `GET /overview/health` + open Findings | P1 |
| Shift load % and mode | `load_ratio` from the dispatcher (expose if not exposed), thresholds from `policy.yaml` | P1·d |
| Technician workload (Gantt) | proposals with `estimated_minutes`, active `work_segments`, PM tasks in the shift | P1·d if the round exposes placements over time; else a list |
| Breaks in the Gantt | no break data | OUT (do not draw) |
| Next 8 hours predicted crossings | Findings with `eta` | P1 |

## 6. Machine detail, `/machines/[id]` (mockup: machine) — new, read-only

| Element | Source | Tag |
|---|---|---|
| Header: photo, ID, model, line, station | plant config + photo | P1 |
| Run hours | no source | OUT |
| Current readings with thresholds | latest Finding values per rule; rules from `rules.yaml` | P1·d |
| Trend chart, sparklines | no signal history | P2 |
| Open work order | active orders on the machine | P1 |
| Work history | finished orders on the machine | P1·d |
| Components watched | `rules.yaml` components for the model | P1 |
| PM schedule | `pm_task` for the machine | P1 |
| Manual | documents indexed for the model | P1 |
| Machine health | `GET /overview/health` | P1 |

## 7. Technicians, `/technicians` (mockup: technicians) — new, read-only

| Element | Source | Tag |
|---|---|---|
| List: name, skill, status, current job, load | `account` + `technician` (skills, `skill_names` in plant.yaml) + `shift_assignment` + active orders and segments | P1·d |
| Status ว่าง / กำลังทำ | derived from an open work segment | P1·d |
| Status พัก | no break data | OUT |
| Detail: current job, step reached, elapsed, next job, done this shift | `work_step_reached`, segments, proposals, finished orders | P1·d |
| Buttons มอบงาน, ดูตารางวันนี้ | assignment goes through dispatch proposals only; do not add a side door | P2 / omit |

## 8. Back office, `/settings/*` (mockup: settings-rules)

All P2. See PHASE-2.md item 4.
