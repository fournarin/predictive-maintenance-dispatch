# ADR-163: The jobs page asks with the control room's panel

Written on 2026-12-24. Supersedes the layout in ADR-147 for `/board`; builds on
ADR-157 and ADR-158. Decided on the owner's delegation (ADR-090).

## Context

The control room (ADR-158) and the jobs page both let a shift lead send a job.
They did it with two panels, two wordings and two sets of buttons, so a lead who
learned one had to learn the other. The jobs page also said the same symptom in
its card, its heading, its summary and its status rail; showed one stock
photograph for every robot of a model, which made different jobs look alike; and
gave its largest space to statuses the lead cannot press.

## Decision

1. **One panel.** `/board` shows the same `Ask` panel as `/overview`: the same
   question, cost, person, warnings and buttons. A press returns to the page it
   was made on. Held work (ADR-059) and finished work, which the control room
   does not ask about, have a small panel in the same frame.
2. **Three columns: the piles, the evidence, the question.** The list is the
   control room's queue in full, with its reasons. The middle holds what the
   panel does not say: where the machine stands, its readings, why the order
   exists, the steps with their pages, what was done to it before, and the record.
3. **The place replaces the photograph.** The piece of line with a pointer at the
   machine tells two jobs apart. A model's photograph does not.
4. **The status rail is gone.** What state a job is in is the pile it is in.
5. **The crew view moves to `/technicians`,** with the machines that are locked
   and the load line. `/board?view=crew` goes there. The control room already
   says who is free on the page where that is decided.
6. **On a phone** the list comes first and a job is its own page, question first.

## Rejected

- **Merging the two pages.** The control room fits one screen because it shows a
  few jobs. The list has to hold the whole shift, held and finished work too.
- **Keeping the photograph beside the strip.** It costs a third of the column and
  says nothing the model number does not.

## Consequences

A change to how a job is sent is made once. The jobs page reads the floor as well
as the round, which is one more request.

## Tests

`web/e2e/board.spec.ts`: sending from the board changes the order and stays on
the board; setting aside keeps the reason; a job under way has nothing to press;
the old crew address lands on the crew page; the phone shows list then job.
