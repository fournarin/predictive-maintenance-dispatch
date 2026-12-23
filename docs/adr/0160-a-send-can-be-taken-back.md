# ADR-160: A send can be taken back until somebody starts

Written on 2026-12-24. Adds to ADR-071 §4 and ADR-132. Decided on the owner's
delegation (ADR-090).

## Context

A shift lead who sent a job to the wrong person had no way to undo it. The
technician could hand it over, which needs them to start it first and write a
note about work that was never begun. On a page whose main button sends somebody
across the shop, one wrong press is an ordinary event.

## Decision

1. **`POST /dispatch/sent/{ref}/take-back`, for a supervisor.** The job is
   proposed again, to the people it was sent to, open from now. The lead is where
   they were before the press.
2. **Only while the job is assigned and has no stretch of work on it.** Both are
   in the one UPDATE, so a technician who presses "start" first keeps the job,
   and the lead is told so.
3. **The answer taken back stays on the record.** What comes back is a second
   proposal. Who took it back and when is in `access_log`.
4. **The ticket is forgotten by the delivery queue** and leaves again when the
   job is next confirmed. If a CMMS has already taken it, it gets the same ref a
   second time, which is its idempotency key (ADR-074 §3); until then it still
   shows the first person. This system has no message that means "not any more".

## Rejected

- **A few seconds in which the send is not real yet.** The page would say "sent"
  about something that was not, and a dropped network would leave it so.
- **Sending it straight to the next person.** Two steps in one press, and the
  second is the question the page already asks well.

## Consequences

The agreement measure (ADR-075) counts both answers. A plant where sends are
often taken back will show more answers than jobs, which is worth seeing.

## Tests

`tests/api/test_the_confirmation_screen.py`: the question is open again with the
same people and a new clock, no ticket leaves, and confirming it again sends one;
a started job is refused; a job with no proposal behind it is refused untouched;
only a supervisor may.
