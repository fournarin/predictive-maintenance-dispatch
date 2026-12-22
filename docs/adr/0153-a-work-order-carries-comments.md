# ADR-153: A work order carries comments, and nobody changes one

Written on 2026-12-22. Extends ADR-025 (the handover note) and ADR-148 (the
append-only reading). PHASE-2 item 6 of the 2026-12 redesign brief.

## Context

The only free text on a job was the handover note, written once by the person
putting the job down, and the objection to a ranking (ADR-059), which goes to
the shift lead and not onto the job. "The spare belt is in bay 3" or "the
guard bolt is seized, bring the long bar" had nowhere to go but a phone call.

## Decision

1. **`work_order_comment`** (migration 0029): order, author, time, text. The
   text is trimmed and 1 to 1000 characters, checked by the service with a
   sentence and by the schema as a backstop.
2. **Append-only by the schema**, with the same trigger the readings use
   (0026). The brief says nobody edits another person's comment; this goes one
   further and nobody edits their own either, because a comment is what the
   next person read and acted on. A correction is a new line.
3. **Technicians, shift leads and engineers write; operators read.** An
   operator reports a fault and follows it, but the job's conversation is the
   crew's. Anyone who can read the job sees its comments on `GET
   /work-orders/{ref}`, oldest first, under the writer's display name.
4. **Only while the job is open**, a proposal not yet confirmed included: the
   note about the spare is worth writing before anyone accepts the job. A closed
   job's record is finished, and a comment on it is refused with a 409.
5. **Shown where the brief asks**: in the board's activity list beside the
   system's own events, and in a section of its own on the technician's job
   screen, each with a two-line form.

## Rejected

- **Editing one's own comment for a few minutes.** A window rule needs a clock
  in the decision and a reason to trust the edited version; a second line is
  simpler and loses nothing.
- **Comments as entries in the access log.** That log records who did what for
  audit; mixing conversation into it would make both harder to read.

## Consequences

- No notifications: a comment shows on the next refresh of the screen it is
  read on. The board already keeps itself fresh.
- The printed ticket does not carry comments; it is printed before the work.
