# ADR-155: A forecast needs ninety minutes of readings, and a restart keeps them

Written on 2026-12-23. Extends ADR-043 (the interval is the gate) and ADR-042
(the windows live in the process). Changes one consequence of each. Decided on
the owner's delegation (ADR-090).

## Context

Driving forty healthy machines through the trigger loop raised twenty-four
forecast tickets in the first half hour. No machine was drifting. The gate
ADR-043 chose refuses a slope whose interval does not fit inside the horizon,
which works on a full window and fails on a short one: `min_samples` is ten, ten
readings a minute apart span nine minutes, and nine minutes of sensor noise has a
slope steep enough to cross most thresholds within the day.

The window is in memory and starts empty with the process (ADR-042). So this was
not a one-off at installation. **Every restart of `worker-runtime`** on a plant
with real sensors would have handed the shift lead a board of machines about to
fail that were not, and a shift lead who meets that twice stops reading forecasts.

`docs/prediction-baseline.md` counted false forecasts on the one healthy channel
of the demo scenario and called it "a number to reduce, and reducing it needs a
decision nobody has made". Measured by when they happen
(`docs/results/false-forecasts.md`, 40 starts a channel): with no minimum, 25% to
62% of starts forecast a healthy channel to fail within two hours.

## Decision

1. **`triggers.trend.min_span_minutes: 90`.** A trend is believed only when the
   readings behind it cover ninety minutes. Three channels of four then raise no
   false forecast in 40 starts and the noisiest raises one in 10%, down from 62%.
   Shorter spans were measured: at 60 the noisiest channel is still at 25%.
2. **A restarted loop refills its windows** from the readings ADR-152 keeps, once,
   on its first tick, and decides nothing from them. Without this the span would
   cost ninety blind minutes at every restart; with it, only a sensor nobody has
   heard from before waits.
3. `eta_error` is recalibrated on the forecasts that remain.

## Consequences

- Inside six hours the error falls slightly and the worst case a great deal
  (417 minutes early to 80 late, at one to three hours).
- **The 6-12 hour error is worse, 241 minutes against 146.** The linear channels
  gave their far-ahead answers in the first ninety minutes; what is left in that
  row is the exponential channel, which a line always reaches late. The
  calibrated interval covers 67% of held-out crossings there, against a target of
  80%, and 78-85% elsewhere.
- A part that goes from healthy to failed inside ninety minutes of a new sensor's
  first reading is met by its threshold rule, not forecast.
- The noise is synthetic. A plant re-runs both scripts on its own readings.

## Rejected

- **Requiring the slope to be some multiple of its error.** It needs a constant
  with no source, which is the reason ADR-043 gave, and it would also delay the
  slow real drifts that forecasting exists for.
- **Raising `min_samples`.** A count means nine minutes on one channel and nine
  hours on another; the span is the thing that separates drift from noise.
