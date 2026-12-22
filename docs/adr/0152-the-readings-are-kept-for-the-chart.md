# ADR-152: The readings are kept for a day, for the machine page's chart

Written on 2026-12-22. Extends ADR-028 (source time and decision time), ADR-044
(the runtime tick) and ADR-147 (the chart component that draws only a real
series). PHASE-2 item 5 of the 2026-12 redesign brief.

## Context

Findings were stored; the readings that produced them were not. The machine
page could print a Finding's value beside its threshold, and the trend chart
built in M2 had nothing to draw. A shift lead looking at a forecast saw an ETA
with no way to see the curve it came from.

## Decision

1. **A `signal_reading` table** (migration 0028): machine, metric, source
   timestamp, value, unit, keyed by the first three. A reading handed over twice
   (a replay after a restart) is written once.
2. **Written by the runtime tick, in the tick's transaction**
   (`pdm.triggers.history.record`), before the rules judge the batch. A reading
   is stored if and only if it was judged, and a reading off the plant map is
   neither.
3. **Bounded by source time, per series.** After writing, each series the batch
   touched is trimmed to `policy.triggers.history.keep_hours` behind its own
   newest reading. The window follows what the sensor reported, not the wall
   clock (ADR-028): a replay of March keeps March, and a sensor that stops keeps
   its last day instead of emptying its chart. With no sweeper of its own, the
   table holds at most a day per series at whatever rate the source sends.
4. **Averaged into `chart_points` equal buckets for a screen**
   (`history.series`). A bucket with no reading is `null`, never interpolated;
   the chart draws `null` as a break, so a silent hour shows as nothing rather
   than a line claiming the machine was measured.
5. **The machine page draws one chart per watched quantity** with the rule's
   own threshold as a dashed line, and an open forecast's crossing as a shaded
   band of ETA give or take `eta_confidence` (ADR-106). A band, not a point,
   because the ETA is only as good as its error.
6. **The band is drawn on the readings' clock.** A forecast's `eta` is decision
   time (ADR-028): decision time at the tick plus how far ahead the crossing
   is. The chart's points are source time, which on a replayed or demo feed
   can be months behind, so a band placed at `eta` would stretch the axis
   across the gap and squash the line to a sliver. The API sends a second
   field, `eta_on_chart`, the same distance ahead of the reading the forecast
   was fitted on (its evidence's `measured_at`), and the chart uses that. The
   caption keeps `eta`, because "about 10:40" has to mean the plant's 10:40.
   A forecast with no `measured_at` gets a caption and no band.
7. **A lone reading is a dot.** A bucket whose neighbours are both empty is
   a path with one move and no line, which draws nothing; the chart marks it
   with a dot so a single reading between two silences is still visible.

Both numbers are recorded decisions with their reasons in `policy.yaml`:
`keep_hours: 24` matches `trend.max_horizon_hours`, so the chart shows as much
past as a forecast looks ahead; `chart_points: 96` is one point per 15 minutes.

## Rejected

- **Keeping every reading.** No screen reads more than a day, and an unbounded
  table on a line of 400 machines is a disk-full incident waiting for a date.
- **A separate pruning job.** One more job class to keep alive for something the
  tick can do in the transaction it already holds.
- **Downsampling on write.** Losing raw readings before anyone has asked what
  resolution the plant wants; the buckets are cheap to compute from a day.

## Consequences

- The board's sparklines can read the same series; not done here.
- A reading stamped far in the future (a sensor with its clock set years
  ahead) becomes the newest of its series, and the trim then deletes every
  honest reading behind it; the chart shows that one point until real time
  catches up. Nothing upstream refuses such a timestamp yet; refusing it
  belongs where signals enter the system, not in this table.
- `keep_hours` is the only thing between the table and the disk. It is checked
  by `tests/triggers/test_history.py`, which feeds a day of minute readings
  through a six-hour window and asserts the row count never exceeds it.
