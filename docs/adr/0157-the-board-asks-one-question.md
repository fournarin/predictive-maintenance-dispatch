# ADR-157: The board asks one question, and every page says the same about the crew

Written on 2026-12-23. Changes the layout of ADR-147's board (PLAN M4) and the
first-visit guide of ADR-145 item 6; the three answers a lead can give (ADR-071,
ADR-132, ADR-141) and where they post are unchanged. Decided on the owner's
delegation (ADR-090), after three reviews of the running screens on the demo
plant (ADR-156): one as a shift lead, one as a technician, one as a designer.

## Context

On a floor of forty machines the board did not answer its own question. What
waiting would cost was in small type in the third row of a field grid; the four
status boxes of the MaintainX pattern were the largest thing on the page, and a
shift lead can press one of them. The same facts stood in the card, the grid, the
description and the activity list. Titles were cut at the first line, so two
reports read the same, and most cards carried the same sample photograph.

Two pages also disagreed. The overview said nobody was free while the board said
one person was: `/technicians` counted a proposal nobody had confirmed as work in
hand. The machine page said "no abnormal signal" beside the open job a forecast
had raised, because it looked for the rule's id and not for its trend's.

## Decision

1. **The job on the right opens with one block**: the cars lost if it waits, the
   person proposed and whether their hands are free, and the answers. Confirming is
   the page's only primary button. When the person proposed is mid-job and somebody
   else is free, that person is offered by name beside it.
2. **The cost of waiting is on every card in the queue**, where the lead compares.
   The order is still the score's (ADR-131); the screen does not re-rank.
3. **State is one pill.** The four buttons go from the board. What a lead cannot do
   is not drawn as a disabled control; one line says who moves the job on.
4. **Each fact once.** What it is, why, which steps, what happened before. Steps
   open in place, on the same page, with their energy steps still in red.
5. **A shape for the kind of trouble** (over its limit, forecast, reported, planned)
   replaces the photograph on a card; the photograph stays on the job.
6. **A proposal is not work in hand.** `/technicians` leaves it out of `holding` and
   counts it as `proposed`, so every page says the same number of people are free.
7. **The station goes with its line** (`line_name` on the ticket): station numbers
   start again on every line, and three cells on this floor are "station 3".
8. **On a phone the sidebar becomes a bar at the bottom**, and a job opens as a page
   of its own. The collapsed sidebar shows every destination as an icon; it used to
   hide them behind the search.
9. **The first-visit guide is one line** a person can dismiss. As a numbered card it
   took a third of a phone's screen and pushed the first job off it.
10. **One name a screen**, the sidebar's: "ใบงาน", "ภาพรวม", "ตรวจขั้นตอน".
11. **A number said in cars is a count of cars.** The screens and the sentences
    quoted ADR-021's cost, which multiplies the cars by the station's bottleneck
    weight: a ninety-minute repair on a one-minute line read as 270 cars. The
    count is now the minutes past the buffer at the line's rate (`cars_lost`), said
    as what happens if the machine has to stop for the repair, because nothing
    here records whether it has stopped. The weighted cost still ranks, unchanged.
12. **A forecast is named as one**, "แนวโน้ม" before the symptom. The title said a
    motor was over its limit while its reading beside it was twenty degrees under.

## Consequences

- The confirm, give, set-aside, release and bring-back routes are untouched, so
  what is recorded about a lead's answers is what it was.
- A lead cannot open the playbook as a separate tab; `?pane=playbook` still opens
  the job with its steps shown.
- The dispatcher still proposes the most important job to somebody mid-job when its
  plan says so. The screen now says it plainly and offers the free person; why the
  plan says so is ADR-159's subject.
- The figures in `docs/results/` are in ADR-021's weighted units, not cars, and
  say so.

## Rejected

- **Sorting the queue by cars lost.** It is one term of the score, and a second
  order on screen would disagree with the one the technician sees.
- **A colour for the selected card's edge.** The owner reads a bar beside text as
  decoration; the outline is the same weight all round.
