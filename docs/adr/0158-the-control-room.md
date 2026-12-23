# ADR-158: The control room

Written on 2026-12-24. Supersedes in part ADR-140 (item 1, one light theme) and
ADR-147 (items 2, 3 and 5: the blue primary, the sidebar, photographs on desk
screens). Replaces ADR-072's place for the machine health panel. Keeps every
rule those records took from trials with people. Decided on the owner's
delegation (ADR-090).

## Context

The owner looked at the board of ADR-157 on 2026-12-23 and rejected it: the
type and the front end were not at the level of a product they would sell, and
the screens were to be drawn again from nothing.

The plan of the line had been the weakest part of the product since the start:
boxes with numbers in them, and a paragraph explaining the boxes. A shift lead
does not think in boxes. They think in the shop: three belts, robots beside
them, people walking between them, and a clock.

## Decision

1. **The shop from above is the page.** `/overview` draws each line as a belt
   with its stations in order, each machine as the robot it is, the people where
   their work is, and the parts between stations. It reads one endpoint,
   `GET /overview/floor`, which returns the plant, each machine's state and the
   shift together, so one picture has one time on it.
2. **What stands on the picture is data.** A station's place is its sequence;
   the gap between two is their buffer (ADR-021); a person stands at a machine
   when their order there is in progress, and is drawn as an outline when they
   have been sent and have not started. What travels on a belt comes from
   `carries` in `plant.yaml`; a line without it carries nothing. Nothing on the
   picture moves, because a moving belt would claim a rate nobody measures.
3. **A stop shows its cost where it lands.** With a proposal selected, the belt
   after that station is tinted and the line's name carries the cars lost, the
   same number as the panel. It is amber while the fault is a forecast.
4. **One question at a time, beside the picture.** The panel says what is wrong,
   what a stop costs, who is proposed and why, and has one primary button. The
   list under it holds the other questions and the orders nobody has, each with
   the reason the dispatch round gave. No screen writes that reason (REQ-G-12).
5. **The shift lead opens the app here.** `/board` keeps the full list, the held
   work, the locks and the overrides (ADR-093 changes only in which comes first).
6. **One bar across the top replaces the sidebar.** The floor needs the width.
   The bar holds the screens, the shift's clock, the synthetic-data label,
   search, the theme and the account. A phone keeps the bar at its foot.
7. **Light and dark.** The device's own setting decides until the reader does;
   the choice is a cookie the server reads, so the first paint is right. ADR-140
   removed a dark wall board because the owner found it busy, and it was busy
   because it carried colour in its layout. This one carries none. Every text
   pair in both themes is measured by `web/lib/v3/contrast.test.ts` at 7:1.
8. **Ink is the action colour.** The blue of ADR-147 was the only colour on a
   screen that did not mean a state. A filled ink button is still one a page.
9. **One type family, looped.** Noto Sans Thai Looped for text and headings, 15
   px on a desk and 18 px on a phone, never under 14 px. ADR-147 mixed four.
10. **A page that loses the API stays, and says it is old.** The page asks
    `/up` before it redraws itself. If nothing answers it keeps the last picture
    under a line that says so and tells the reader to check the board before
    pressing again. A page that cannot be drawn at all says the same.
11. **The health panel is on `/machines`,** where somebody looking at a machine
    over weeks already is.

## Rejected

- **A three-dimensional or isometric floor.** Machines at the back hide behind
  those in front, and labels stop being readable at arm's length.
- **A colour for every machine.** Forty green robots hide the one red one
  (ISA-101). A normal machine is grey.
- **Drag and drop on the shift chart.** Moving a job is an override with a
  reason (ADR-033); a drag has nowhere to ask for one.
- **A chart or component library.** Each is a new dependency (ADR-008), and the
  floor is not a chart any of them has.

## Consequences

- `plant.yaml` gains the optional `carries` on a line. Existing files load as
  they were.
- The other screens inherit the tokens, the bar and both themes at once, and
  move to this look one at a time.
- `web/check-the-overview-screen.py` reads the new page without a browser and
  still fails if a forecast loses its interval or a held order loses its reason.

## What is not known

Nobody who runs a shift has used this page. Its reading order was reviewed by
the agent only, on simulated data. A plant with more than about six lines will
need the picture to scroll or to show one line at a time, and that has not been
built.

## What would reverse this

A trial in which shift leads find the first job to decide slower on the floor
than on the board would make the board the first screen again: that is one line
in `web/lib/screens.ts`.
