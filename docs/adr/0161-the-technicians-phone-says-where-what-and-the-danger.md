# ADR-161: The technician's phone says where, what and the danger

Written on 2026-12-24. Supersedes in part ADR-145 (item 2, the legend, and item
6, the first-visit guide, on the technician's job page) and ADR-147 (the job
page's header with a photograph, its status tiles and its tabs). Keeps the lock
flow of ADR-135 and ADR-136, what the offline queue promises (ADR-062), one job
at a time (ADR-093) and pages that work without JavaScript (ADR-058). Decided on
the owner's delegation (ADR-090).

## Context

The owner read the job page as a stranger would and named three faults: the
head of the screen was so full it was cut over several lines, the strip of
numbers 1 2 3 4 did not say what it was, and the button to carry on sat low in
the page rather than at the thumb. Run on a phone, all three were true. The head
held the machine, the station, a clock, a label and four tiles; the tiles
needed a legend; and the one button moved down the page as the text grew.

Somebody standing at a machine in gloves asks three things in this order: where
do I go, what can hurt me there, what do I do next.

## Decision

1. **Where comes first, and it is drawn.** The machine's number is the largest
   thing on the page, because it is the thing painted on the robot. Under it is
   the piece of line it stands on, drawn as the control room draws it: the
   station, its two neighbours, and a pointer at the one robot. It reads
   `GET /line/plan`, which every role may read, and which carries places and
   states and nothing about people, orders or reports.
2. **Danger is laid out as a safety label is.** The signal word fills the top of
   its card in its own colour, the signs stand under it, then the points to lock
   (ISO 3864-2 and ANSI Z535.4 grade the words). The same card stands on the job
   page, before the walk, and on every step that carries a hazard. No other card
   on these pages has a coloured top, so it cannot be mistaken for one. It is
   made only of marks an engineer put on approved steps (REQ-H-02).
3. **One button, held at the thumb.** It stays at the foot of the screen however
   far the page is scrolled, and it says what it does: "ทำต่อขั้น 2 ตัดพลังงาน".
4. **A lock is never confirmed from that button.** Each switch and each lock is
   pressed on its own tile, in its own place on the page. While one is missing
   the button only takes the reader to it. A pinned button that confirmed the
   next point would let two quick taps in gloves confirm two of them.
5. **A new step's button waits a moment.** It takes no press for its first 0.7 s,
   so a double tap does not carry somebody past a step unread. The figure is a
   judgement, not a measurement: longer than a double tap, shorter than reading
   the first line.
6. **Reading ahead is allowed, doing ahead is not.** A step opened before the
   locks of an earlier one says so above its instruction, in red, and its button
   goes back to the step that is missing. The API refuses either way.
7. **The head says one thing.** The page's name and the time on the job page; on
   a step, "ขั้นที่ 2 จาก 10" and the machine under it. The rail under it shows
   how far, and needs no legend.
8. **The rest is a list.** All steps, messages, what was repaired here before,
   hand over, close, disagree and print are rows under the button, each a page
   of its own with the way back.

## Rejected

- **A map of the shop with a route.** The system knows the order of the
  stations, not the aisles. A route would be invented.
- **Confirming a point by holding the button down.** A hold needs a script, and
  these pages have to work without one.
- **The danger card behind a tap.** Fewer words on the first screen, and the one
  thing nobody may miss is the one that moved.

## Consequences

- The four tiles, their legend and the first visit's three lines are gone, with
  the tests that held them.
- The floor's drawing is shared between the control room and the phone
  (`web/app/ui/v3/floor.css`, `place.tsx`), so a robot looks the same in both.

## What is not known

No technician has used these pages. Reach, reading distance and pressing in
gloves were judged from 390 and 360 px pictures, not from a hand. The first
trial should time the walk from opening the job to standing at the right robot,
and count presses that landed on the wrong tile.

## What would reverse this

If people in a trial still ask which robot, the drawing has not earned its place
and a photograph of the machine should take it.
