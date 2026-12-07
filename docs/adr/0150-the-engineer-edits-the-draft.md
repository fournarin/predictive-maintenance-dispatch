# ADR-150: The engineer edits the draft before approving

Written on 2026-12-07. Extends ADR-064 (edit and approve), ADR-146 (the review
card's found-on-page check), ADR-148 and ADR-149. Decided by the agent on the
owner's delegation (ADR-090). PHASE-2 item 3 of the 2026-12 redesign brief.

## Context

Before this record, an engineer approving a draft could:

- reword a step;
- write the Thai;
- after ADR-148, say a drafted range is not a measurement.

They could not make a step a measurement when the reader had not offered one,
or correct a range other than by rewording. A reworded step was also never
checked against its page again: ADR-146's check ran on the drafted words only.

## Decision

1. **What a step records is the approver's call; the range is still the
   page's.** `Approval.ranges` sets, per step:
   - `checkbox`, which removes a field;
   - `pass_fail`;
   - `number`, with `words` quoted from the step itself.

   `field_from_quote` reads the range from those words with the same pattern
   as the drafter. The words must appear in the step and state exactly one
   range with a unit. A typed figure that is not in the step is refused
   (autonomy rule 8). The review form shows each step's kind and quoted words,
   and sends only what the approver changed.
2. **Every change is recorded, before and after.**
   - Rewordings stay in `edits` (ADR-064), which the edit rate counts.
   - Field and condition changes go to a new `step_changes` column on the
     proposal (migration 0027). They are kept on the proposal for the reason
     `edits` is: the playbook row is overwritten on the next approval
     (ADR-018).
   - Who and when are the proposal's `decided_by` and `decided_at`.
3. **An edited step is checked against its cited page before approval.** The
   review screen runs ADR-146's `locate` on every reworded step. When the new
   words are not on the page, approval is held, the screen names the steps,
   and the approver has to tick "อนุมัติทั้งที่ข้อความที่แก้ … ไม่พบในหน้าคู่มือ"
   to go on. It warns, it does not refuse: ADR-064 made the engineer the
   authority over the model's words. A page the index never read is not
   checked, and the card already says so.
4. **The approval is refused as a whole** when its result breaks a rule: a
   condition left reading nothing (ADR-149), an energy mark (ADR-136), or a
   field whose words are not in the step. The refusal happens before the
   proposal is claimed, so the draft stays in the queue.
5. **Steps are not reordered, added or removed here.** The citation proves each
   step's words, not their order, and the manual's order is the only source for
   it. A draft in the wrong order is sent back with a note, which is what the
   form has always said about adding or removing steps. A condition is set or
   removed by rewording the step it is on (ADR-149), not by a separate control,
   so a condition always quotes words the approver can see in the step.

## Consequences

- An engineer can turn "Deflection 4 to 6 mm is normal" into a measured step
  without waiting for a redraft, and the record says who did it and when.
- The edit rate in the report still counts rewordings only. Field changes are
  a separate, countable list.
- **Not done:**
  - reordering;
  - a condition control separate from the step's words;
  - editing a proposal after it is decided. The approved playbook is changed
    by a new draft or a technician's objection (ADR-038), as before.
