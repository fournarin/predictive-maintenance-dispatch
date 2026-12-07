# ADR-148: A step can record a measured value

Written on 2026-12-06. Extends ADR-135 (a step carries what it does to the
machine's energy) and ADR-134 (where a job's steps have got to). Decided by the
agent on the owner's delegation (ADR-090); PHASE-2 item 1 of the 2026-12
redesign brief.

## Context

The owner asked whether a short step is enough. For a step that says "measure
belt deflection", it is not: the manual gives a range, and the procedure's next
step depends on the value ("if deflection is outside that range, slacken the
motor mount bolts"). Today such a step is passed by tapping "done", so a closed
order proves the step was reached and nothing about what was found. CMMS
products model each step as a typed field for the same reason.

A range is a safety-relevant constant. Autonomy rule 8 and invariant 4 apply: it
needs a source, and the source can only be the cited page.

## Decision

1. **`PlaybookStep.field`**, optional: `checkbox` (absent: today's behaviour),
   `number` with `unit` and at least one of `min` and `max`, or `pass_fail`.
   A number field carries `source_text`, the exact words its range was read from,
   and the contract refuses a field whose `source_text` is not in the step's
   `text`. `text` is the span the page citation proves, so the range is proved by
   the same citation. No source, no field.
2. **Read at build time, deterministically.** `pdm.playbooks.fields` finds one
   range with a known unit in a step that asks for a measurement ("must be 4 to
   6 mm"). A single figure ("torqued to 10 Nm") is a setting and stays a
   checkbox. Two ranges in one step, an unknown unit or a reversed range also
   leave a checkbox: a wrong field is worse than none (principle 5). No model
   decides it (ADR-003), and the engineer approves it with the rest of the step.
   A rewording at approval that drops the quoted words is refused.
3. **`step_reading`**, append-only. One row per recording. The latest row per
   step is the step's value, so re-measuring after re-tensioning is a new row,
   not an overwrite. Each row copies the range from the order's
   `playbook_snapshot`, and `out_of_spec` is computed by the service from that
   range. A screen never sends it.
4. **A measured step is not passed by moving on.** `progress` refuses to move
   past a measured step that has no value, as it refuses an unfinished isolation
   (ADR-135). Out of spec is recorded and shown, not a wall: the procedure's next
   step, or the engineer, is the answer to it.
5. **Where the value shows:** the step on the technician's phone (with the range
   in the manual's words), the ticket's `readings`, the closed order, the machine
   page's `readings`, and the review screen, which shows the field and its quoted
   words under the drafted step.

## Consequences

- `docs/contracts.md` documents `field`. Migration 0026 adds `step_reading`.
- Old playbooks and snapshots have no `field` and behave as before.
- Conditional steps (PHASE-2 item 2) can branch on a recorded value. Editing a
  field by hand (item 3) needs the same source check, which this ADR already
  enforces in the contract.
- What this does not do: it does not read a range from a table or a figure on the
  page, only from the step's own sentence. Tolerances that live in a table stay
  checkboxes until a person marks them, which item 3 makes possible.

## Rejected alternatives

- **The engineer types the range at approval.** A number retyped from memory is
  the defect ADR-087 exists to catch. A range quoted from the cited words can be
  checked against the page; a typed one cannot.
- **Out of spec as a value the screen sends.** That would let the client decide
  what the server records. It is computed where the range lives.
- **Blocking the next step when a value is out of spec.** The manual's next step
  is usually the correction. Blocking it would push technicians to type an
  in-spec number to get past.
