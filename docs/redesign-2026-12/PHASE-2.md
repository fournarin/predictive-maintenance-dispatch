# Phase 2: features that need backend work

Start only when phase 1 is merged (PLAN section 0). Do the items **in this
order**: each one unlocks the next and each is useful alone. Every item needs
its own ADR (contract or schema change), migration with Alembic, tests first,
and the same gates and review as phase 1. If an item needs a decision only the
owner can make, write the question at the top of PROGRESS.md and move to the
next item.

The order is by value to a technician first (autonomy rule 2), then to the
shift lead, then to the report.

---

## 1. Measured-value steps

**Why**: the owner's question "is a short step enough?" The answer is no: a
procedure that says "measure belt deflection" must record the measurement.
CMMS products (MaintainX, Fiix) model each step as a typed field. A recorded
value is evidence the step was done and feeds the machine's history.

**Scope**
- Playbook step gains an optional `field`: `checkbox` (default, today's
  behaviour) | `number` with `unit`, `min`, `max` | `pass_fail`.
- `min`/`max`/`unit` must be copied from the cited manual page text by the
  drafter and **approved by the engineer** like every other step content.
  They are safety-relevant constants (autonomy rule 8): no source, no field.
- `step_confirmation` stores the value; out-of-spec is computed, not typed.
- Technician screen renders the field (mockup `technician-job.html`, steps 3,
  4, 6); review screen shows and approves it.
- Contract update in `docs/contracts.md`; `playbook_snapshot` carries the field
  so a closed order proves what was asked and what was recorded.

**Acceptance**: e2e: enter 7.5 against 4–6 mm → marked out of spec, cannot be
silently skipped; value visible on the closed order and the machine page.

## 2. Conditional steps (if / else)

**Why**: the owner: one fault is not always fixed one way; it can depend on
what is measured at the machine. The synthetic manual itself says so: page 4
step 4 applies only "if deflection is outside that range", and page 3 gives a
cause order (tension → bearing → airflow).

**Scope**
- A step may carry rules on its recorded value: `when <range or result>` →
  `go to step n` | `close allowed` | `escalate to engineer`.
- Evaluated deterministically at runtime from approved rules (ADR-003 holds:
  no model decides anything).
- Every rule must cite its page. A path that ends with no instruction ends in
  "not found, see manual page X or ask an engineer" (principle 5).
- Review screen: the builder in `review.html` (rules under steps 3, 4, 6).

**Acceptance**: unit tests for the evaluator including loops (re-measure after
re-tension) with a guard against infinite loops; e2e for both branches.

## 3. Engineer edits the draft

**Why**: today the engineer can only approve, send back or dismiss. Fixing one
wrong word means a new draft. The mockup lets them edit text, reorder, set the
field and rules, then approve.

**Scope**: edits are recorded (who, when, before/after) and each edited step
still needs a page citation; the "text found on page" check from ADR-146 runs
on the edited text and warns when it no longer matches.

## 4. Back office, read-only first

**Why**: the owner wants settings managed from screens, and the project's rule
is that real data loads without code changes. Config is YAML on purpose
(`check_config_is_read`, provenance comments). Editing it from a screen is a
design decision with safety weight.

**Scope, step 1 (safe)**: `/settings/*` screens that **show** plant, machines,
technicians and skills, shifts, rules and thresholds (with their provenance
comments), policy, sinks; each with "download as YAML" and a validation report
of the files as loaded. Pill buttons (owner's request).

**Scope, step 2 (needs the owner)**: editing. Write an ADR proposing either
"edit in the screen, validate, write a new YAML revision for an engineer to
apply" or "store in the database with YAML export". Do not implement editing
of safety-relevant values without the owner's answer.

## 5. Signal history

**Why**: trend charts and sparklines in the machine and board mockups need a
series. Today findings are stored but readings are not.

**Scope**: a bounded readings table (retention set in `policy.yaml` with its
provenance), written by the runtime worker from the SignalSource, downsampled
for display; the `TrendChart` component from M2 then draws on the machine page
with threshold and the ETA error cone (`eta_confidence`).

**Acceptance**: storage bounded and tested; the chart never draws a gap as a
line.

## 6. Comments on work orders

A small `work_order_comment` entity (author, time, text) shown in the activity
list on the board and the technician screen. No editing of others' comments.

---

## Out of scope even in phase 2

Parts and inventory, purchase orders, break schedules, run-hour counters:
there is no source for them in this project and inventing one would break
principle 4 (nothing blocks on plant data) the other way round, by pretending
data exists. List them in README limitations if the screens' absence of them
needs explaining.
