# ADR-156: The demo is a plant of its own, worked through by the system itself

Written on 2026-12-23. Extends ADR-032 (synthetic signals), ADR-078 (the invented
roster) and ADR-094 (the head start). Changes what `scripts/rehearse.py` leaves
behind (ADR-067). Decided on the owner's request for a demo that looks like a
plant and is kept apart from what is measured.

## Context

The demo ran on the measuring instrument: four machines, three technicians, one
twelve-hour scenario. That is right for a measurement, where one true crossing a
channel is the point, and wrong for showing somebody a maintenance system:

- a line of four machines does not look like a body shop, and the screens built
  for a busy floor were never seen on one;
- nothing recovers. Closing a job changes no sensor, so the machine that was
  repaired is forecast to fail again;
- it is over after twelve hours, and before that the hour on the screen is not the
  hour in the room;
- there is no history, so every list of past work and every trend is empty.

Making the measuring scenario larger would have changed every figure in
`docs/results/`.

## Decision

1. **A second plant**, `fixtures/plants/demo-body-shop/`: 3 lines, 20 stations, 40
   machines, 12 technicians on three shifts. Its `rules.yaml` and `policy.yaml` are
   byte for byte the shipped ones, held by a test, so the demo differs only in the
   size of its floor. `config/` and `LINE_A_TWELVE_HOURS` are untouched and a test
   refuses any other script that reads the demo.
2. **Its sensors heal.** `DemoPlantFeed` reads each channel as a function of when
   the machine was last repaired, which it takes from the closed work orders. A
   part reads healthy, drifts for some hours, and crosses its threshold; closing
   the job puts it back. It holds no state, so a restarted worker carries on.
3. **Its past is worked, not typed.** The seed runs three weeks through the same
   services the API and the workers call, on a `SimulatedClock`, and stops at the
   present. The last 26 hours go through the trigger loop reading by reading; the
   days before place their crossings where the sensors would have, without the two
   million readings the system would have thrown away. The numbers on every screen
   agree because one system made them.
4. **The last hour is staged.** Five machines are aimed so that it opens on three
   jobs at three different steps and a decision worth making, whatever the hour.
   Only when the wear begins is chosen; the loop raises the ticket, the round
   proposes, and the shift lead's answer goes through the same gate.
5. **Lines have names.** `plant.yaml` takes an optional `name` per line, as it does
   per station, and lines are listed in the order the file gives them.
6. **`rehearse.py` leaves this plant up.** Its checks still run on `config/`, which
   is what an installation starts from; then the rehearsal's own database is
   dropped and the demo is seeded into a new one.

## Consequences

- Seeding takes about half a minute.
- The four approved procedures are written in the fixture rather than drafted. Each
  English step is held to the words of the page it cites by a test, and goes
  through the real approval, which checks the Thai's figures.
- How often machines fail, how long repairs take and what people wrote are
  invented. No rate, saving or trend read off the demo says anything about a plant.
- The roster ends two weeks after the seed.

## Rejected

- **Inserting finished rows.** Faster, and the counts on two screens drift apart
  the first time a status rule changes.
- **Running the old scenario at 60x to fill a history.** It compresses the time
  people are given as well, which ADR-094 removed.
