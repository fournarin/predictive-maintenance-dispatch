# ADR-159: Nobody starts a second job while on a first, and the waiting list has an order that can be checked

Written on 2026-12-24. Corrects the model of ADR-054 §2 and the order the board
shows (ADR-131, ADR-157 item 2). The gate, the score, its weights and the
objective are unchanged. Decided on the owner's delegation (ADR-090).

## Context

On the demo plant (ADR-156) the round proposed a stopped bottleneck to somebody
in the middle of another repair while a person with the same skill stood free.

The solver knew about the running job in one way: `capacity_left` took its
minutes off the person's total. The model then asked only that a new job end
inside what was left, so a person with sixty minutes of work on them and three
hours of shift was, to the model, somebody free now for two. Two people looked
equally good at minute 0, and the tie went to whoever sorted first.

The comparison in `docs/results/` could not have shown this. Its simulator asks
who starts now and hands the solver only the people who are free.

The board had a second fault in its order. It sorted proposals by the score
frozen on each. Two of the five terms are normalised across one round's queue
(ADR-045 §1), so scores from two rounds are not on one scale: a rattle proposed
alone can carry a higher one than the bottleneck proposed ten minutes before.

## Decision

1. **Minute 0 is now, and a person's first free minute is after the work already
   on them.** A new job starts no earlier than that and still ends inside their
   shift. The horizon is the end of the shift, and the greedy plan handed to the
   solver as its first solution is laid out from the same minute.
2. The minutes on somebody are the full estimates of the jobs released to them,
   which is less than `capacity_left` subtracts: an offer nobody has answered
   still takes its minutes out of the shift (ADR-071 §3), and it has started no
   clock. Otherwise the free person offered a small job first is as busy as the
   one under a machine, and the bottleneck goes to the second.
   A job under way counts for what is left of it: the later of what the clock
   says, the rest of the estimate, and what the steps say, the share of the
   estimate the steps not yet done are of all of them. On step two of ten after
   eighteen of twenty-five minutes that is twenty-three, not seven. Past the
   estimate with no steps to go by it is the whole estimate again, because a job
   with no known end is not about to end. The share treats steps as equal, which
   they are not; it errs towards the job that has got less far. The first version counted the whole estimate
   always, and an oil leak was then queued behind somebody on step two of ten,
   three minutes over, while a mechanic was free in ten. The gate still subtracts
   whole estimates (ADR-045 §4): how loaded the shift is and who is free first
   are two questions.
3. **The list of proposals has an order a person can check by eye**: the most
   serious first, what has happened before what is forecast, then the cars lost,
   then the longest wait. It carries its place as `rank`, and the screens sort by
   that. The score still decides which jobs are offered and to whom, and stays on
   the record with its sentence as what the round decided. Scoring the waiting
   ones again together was tried and dropped: two close scores change places as
   their waits grow, so the list moved under the reader, and a 34 stood above a
   41 for a reason no number on the screen gave.

## Consequences

- The three grids were run again: 9,000 rows, byte for byte the ones committed.
  That is the expected answer for a simulator that never passes in a busy
  person, and it means these figures say nothing about this change either way.
- With nobody free, a job is still proposed to a busy person, for when they
  finish. Their card says where they are and about when.
- `rank` moves only when a proposal is answered, added or expires.

## Tests

`tests/dispatch/test_the_solver.py`: a job starts at minute 60 behind a
sixty-minute one just begun and at minute 10 behind one with ten left; a job past
its estimate on an early step does not count as nearly done; the free person is chosen over the busy one who sorts first,
also when that free person has an unanswered offer; nothing is planned past the end of a busy person's shift.
`tests/api/test_the_confirmation_screen.py`: two proposals from two rounds come
back in one order, whatever score each was frozen with, and of two equally
serious ones the one that costs more cars is first.
