# ADR-149: A step can depend on what was measured

Written on 2026-12-07. Extends ADR-148 (a step can record a measured value).
Decided by the agent on the owner's delegation (ADR-090). This is PHASE-2 item 2
of the 2026-12 redesign brief.

## Context

The owner pointed out that one fault is not always fixed the same way: what to
do can depend on what is measured at the machine. The synthetic manual says
this itself. On page 4, the step "If deflection is outside that range, slacken
the motor mount bolts and reset tension" applies only when the measurement
before it is out of range. After ADR-148, a technician whose belt measured 5 mm
was still sent to that step. They had to read the condition and decide for
themselves to skip it.

ADR-003 limits how this can be done. No model may decide which step a
technician does next. Principle 5 also applies: a path that runs out of
instructions must say so rather than guess.

## Decision

1. **`PlaybookStep.when`**, optional, holds:
   - `step`: an earlier step that records a value;
   - `when`: `out_of_spec` or `in_spec`;
   - `source_text`: the manual's words for the condition, which must appear in
     this step's own `text`, the span the page citation proves;
   - `measure_again` and `again_text`, only when the words say to measure again.

   With no `when`, the step always applies.
2. **Rules on the steps taken together** are checked by
   `condition_problems`, which `Playbook` runs on every status:
   - a condition reads an earlier step, that step records a value, and it is
     not itself conditional (a skipped step records nothing to read);
   - an isolation, verify or restore step is never conditional, because the
     lock register and the restore checks assume that every isolation written
     down is done (ADR-135);
   - a step with a wait is never conditional, because a wait is confirmed at
     the API whatever the route says (ADR-136);
   - going back to measure again is only allowed on an out-of-spec value, so
     the loop ends when the value comes into spec.
3. **The drafter reads conditions at build time**, deterministically
   (`pdm.playbooks.fields.condition_from_text`):
   - a step that *starts* "If … is outside / within that range," depends on
     the nearest earlier number step, and one that starts "If … fails / passes,"
     on the nearest pass/fail step;
   - the clause has to end there, at a comma or semicolon. "Outside that range
     or the belt is cracked" carries a second condition that this cannot see,
     and "within the range of the robot" is not a measurement;
   - "measure it again" or "re-measure" in the same step sets `measure_again`,
     unless the sentence negates it;
   - anything else stays unconditional.

   The review card shows the condition with its quoted words, and the engineer
   approves it like the rest of the step.
4. **The runtime decides from the snapshot and the recorded values alone**
   (`pdm.playbooks.route`, a pure module under the `domain-touches-no-io`
   import contract):
   - `applies` is true, false, or undecided while the value it reads is not
     recorded. An undecided step is **done, not skipped**: skipping is what
     needs a reason;
   - `after(step)` is the next step that applies, or closing when none is
     left, or, for a `measure_again` step, a return to the measuring step;
   - the return is capped at `safety.measure_attempts` recordings, set in
     `policy.yaml`. After that the next thing is an engineer, not another
     round. The way on is kept ("ถามวิศวกรแล้ว ไปขั้นที่ 6"), because the steps
     after a loop can be the ones that take the locks off, and a stop with no
     path would leave a machine locked out;
   - on the step a loop sent the technician back to, a value recorded before
     the move does not count. Without this, "next" would go round the loop on
     the failed value and never reach the cap.

   The ticket carries `route`: for each step, whether it applies and what
   follows it. The phone's "next" button goes where that says, and its label
   names the step ("ทำขั้นนี้แล้ว ไปขั้นที่ 6"). A conditional step says whether
   it applies, why, and the manual's words. A skipped step can still be opened
   and says it can be skipped.
5. **The API follows the same rules:**
   - a measured step that the values say to skip is not waiting for a value,
     so progress and closing "fixed" do not ask for one (ADR-148);
   - an approval is checked against these rules before the proposal is
     claimed. Removing the value a condition reads ("not a measurement", or a
     rewording that drops the range) is refused with the draft still in the
     queue. Rewording a conditional step reads its condition again from the new
     words, so rewording is how an approver corrects or removes one;
   - progress itself is not refused for going to a step out of order. Today a
     checkbox step can be reached by URL, and moving on was never the
     evidence; the recorded values are.
6. **`measure_attempts: 3`** is the agent's assumption, pending the owner: one
   measurement, one correction, one re-check. Every recording counts, a typo
   corrected included. The cap is on the screen's offer of another round:
   closing as "fixed" after the engineer stop is not refused, because the
   engineer may accept the value, and the out-of-spec value stays on the closed
   order for the shift lead to see. A value still out of spec after a
   second correction is a question for an engineer, not a third try. The
   setting decides nothing about the plant's steps, only when the screen stops
   offering another round. The schema's default is the same 3 and cites this
   record.

## Consequences

- The belt procedure now runs the way its page reads:
  - 5 mm measured skips the correction;
  - 7.5 mm leads to it;
  - the e2e test `web/e2e/measured.spec.ts` walks both branches.
- **Not done:**
  - a condition the words do not state cannot be added, so the "re-measure
    after re-tensioning" loop the synthetic page implies but does not write is
    not drafted. That waits for the engineer editing a draft (PHASE-2 item 3);
  - conditions on two values, and "go to step n" jumps that are not a skip, are
    not modelled. No manual in the corpus needs them.
- The approver can remove a wrongly read condition only by rewording the step,
  which reads the condition again (`apply_edits`). Item 3 gives this a control
  of its own.
