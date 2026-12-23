"""The demo plant's signals: a floor that wears, is repaired, and wears again (ADR-156).

`LINE_A_TWELVE_HOURS` is a measuring instrument. It has four machines, one
ending, and curves that never recover, because a scenario with a repair in the
middle has no single true crossing to score a forecast against (ADR-032). That
makes it a poor demonstration: it is over in twelve hours, and closing a job
changes nothing on the sensor.

This feed is the other thing. Every wearing channel reads healthy, starts to
drift some hours before it fails, and crosses its rule's threshold a fixed time
after its last service, and **a job closed on the machine is what services it**.
So a demo opened at any
hour of any shift shows a plant in the middle of its day, and closing a job on
screen brings the reading back to normal at the next sample.

Nothing here is measured, and nothing measured may read it: the figures in
`docs/results/` come from `SyntheticSource`, which this module does not touch.

It holds no state. Where a channel stands is a function of when it was last
serviced, which the caller reads from the closed orders, so a restarted worker
carries on instead of starting the day again.
"""

from __future__ import annotations

import random
from collections.abc import Callable, Mapping
from datetime import datetime, timedelta
from typing import NamedTuple

from pdm.contracts import MachineId, RuleId, Signal

SAMPLE = timedelta(minutes=1)

# How far back a fresh process hands readings over: `triggers.trend.window_minutes`
# in policy.yaml, so the trend a forecast is fitted on is there at once.
BACKLOG = timedelta(minutes=120)

# A worn part does not get worse for ever. Past the threshold the reading stops
# rising at this share beyond it, instead of a motor reading 400 degrees because
# nobody came for a week. Display only; no rule reads it.
WORST = 1.3


class Metric(NamedTuple):
    """One kind of sensor tag, healthy and at its rule's threshold.

    `healthy` is the nominal value the synthetic manuals state for the model, or
    the scenario's own baseline where the manual states none; `threshold` repeats
    `rules.yaml`, and a test holds the two equal.
    """

    rule_id: RuleId
    unit: str
    healthy: float
    threshold: float
    noise: float
    # How long before the crossing the drift starts to show. Long enough for the
    # trend to see it (`triggers.trend.min_span_minutes`) and a shift to plan for it.
    warning: timedelta = timedelta(hours=6)
    # Nothing leads up to it: healthy, then failed (ADR-020's unpredictable case).
    sudden: bool = False


METRICS: Mapping[str, Metric] = {
    "motor_temp_c": Metric(
        RuleId("R-motor-temp-high"), "degC", 62.0, 85.0, 0.35, timedelta(hours=7)
    ),
    "servo_current_a": Metric(
        RuleId("R-servo-current-high"), "A", 8.0, 12.5, 0.12, timedelta(hours=5)
    ),
    "interlock_closed": Metric(
        RuleId("R-safety-interlock-open"), "bool", 1.0, 1.0, 0.0, sudden=True
    ),
    "cycle_time_s": Metric(RuleId("R-cycle-time-drift"), "s", 57.0, 62.0, 0.2, timedelta(hours=9)),
    "fan_rpm": Metric(RuleId("R-fan-rpm-low"), "rpm", 1500.0, 1200.0, 8.0, timedelta(hours=8)),
}


class Channel(NamedTuple):
    """One tag on one machine, and how long after a service it crosses its threshold."""

    machine_id: MachineId
    metric_name: str
    # None is a part that does not wear during a demo.
    crosses_after: timedelta | None
    # The drift before the crossing, where this machine differs from its metric.
    warns: timedelta | None = None

    @property
    def warning(self) -> timedelta:
        return METRICS[self.metric_name].warning if self.warns is None else self.warns


def _wears(machine: str, metric: str, hours: float, warns: timedelta | None = None) -> Channel:
    return Channel(MachineId(machine), metric, timedelta(hours=hours), warns)


def _steady(machine: str, metric: str) -> Channel:
    return Channel(MachineId(machine), metric, None)


# Which machines give trouble, and how often. Invented, and chosen so that a day
# has a handful of crossings spread over the three lines and all five rules, on
# the machines a body shop would worry about: most trouble at the roof station
# (mb-03, no buffer) and the hemming cells. MC-206 is the one that keeps coming
# back, and too fast to be forecast, so the history page and the "fails most" list
# have something to say and the plant has a fault the trend does not catch.
_WEARING: tuple[Channel, ...] = (
    _wears("MC-102", "motor_temp_c", 91),
    _wears("MC-104", "servo_current_a", 122),
    _wears("MC-107", "motor_temp_c", 143),
    _wears("MC-108", "fan_rpm", 167),
    _wears("MC-109", "servo_current_a", 118),
    _wears("MC-111", "cycle_time_s", 156),
    _wears("MC-203", "motor_temp_c", 109),
    _wears("MC-206", "servo_current_a", 41, timedelta(minutes=40)),
    _wears("MC-207", "motor_temp_c", 83),
    _wears("MC-208", "interlock_closed", 131),
    _wears("MC-209", "fan_rpm", 137),
    _wears("MC-211", "servo_current_a", 149),
    _wears("MC-214", "motor_temp_c", 128),
    _wears("MC-217", "cycle_time_s", 97),
    _wears("MC-302", "servo_current_a", 113),
    _wears("MC-304", "motor_temp_c", 101),
    _wears("MC-305", "fan_rpm", 87),
    _wears("MC-306", "interlock_closed", 211),
    _wears("MC-308", "servo_current_a", 139),
    _wears("MC-309", "cycle_time_s", 173),
)

_WELDING = (
    *("MC-102", "MC-103", "MC-104", "MC-105", "MC-106", "MC-107", "MC-109", "MC-110"),
    *("MC-203", "MC-204", "MC-205", "MC-206", "MC-207", "MC-208", "MC-210", "MC-211"),
    *("MC-212", "MC-213", "MC-214", "MC-215", "MC-216"),
    *("MC-302", "MC-303", "MC-304", "MC-306", "MC-307", "MC-308"),
)
_HANDLING = (
    *("MC-101", "MC-108", "MC-111", "MC-201", "MC-202", "MC-209", "MC-217", "MC-218"),
    *("MC-219", "MC-301", "MC-305", "MC-309", "MC-310"),
)


def _channels() -> tuple[Channel, ...]:
    wearing = {(one.machine_id, one.metric_name): one for one in _WEARING}
    tags = [(m, k) for m in _WELDING for k in ("motor_temp_c", "servo_current_a")]
    tags += [(m, k) for m in _HANDLING for k in ("fan_rpm", "cycle_time_s")]
    # A door switch is read only where it plays a part; one on every cell would
    # be 27 flat lines at 1.
    tags += [(str(m), k) for m, k in wearing if k == "interlock_closed"]
    return tuple(wearing.get((MachineId(m), k)) or _steady(m, k) for m, k in tags)


DEMO_CHANNELS: tuple[Channel, ...] = _channels()

# When each (machine, rule) was last put right.
Serviced = Mapping[tuple[MachineId, RuleId], datetime]


def value_at(channel: Channel, since_service: timedelta) -> float:
    """The true reading this long after a service, before the sensor's own noise."""
    metric = METRICS[channel.metric_name]
    if channel.crosses_after is None:
        return metric.healthy
    left = channel.crosses_after - since_service
    if metric.sudden:
        return metric.healthy if left > timedelta(0) else metric.healthy - 1.0
    drifted = min(max(0.0, 1.0 - left / channel.warning), WORST)
    return metric.healthy + (metric.threshold - metric.healthy) * drifted


def sample(channel: Channel, at: datetime, serviced: datetime | None) -> Signal:
    """What the tag reads at `at`. The same instant always reads the same.

    A wearing part nobody has a service record for reads healthy: the seed writes
    one for each, so this is a database the demo was not seeded into.
    """
    metric = METRICS[channel.metric_name]
    value = metric.healthy if serviced is None else value_at(channel, at - serviced)
    if metric.noise:
        # Seeded per reading, not per stream, so a restarted worker that hands the
        # last two hours over again hands over the readings already stored.
        rng = random.Random(f"{channel.machine_id}:{channel.metric_name}:{at.timestamp():.0f}")
        value += rng.gauss(0.0, metric.noise)
    return Signal(
        timestamp=at,
        machine_id=channel.machine_id,
        metric_name=channel.metric_name,
        value=round(value, 3),
        unit=metric.unit,
    )


class DemoPlantFeed:
    """The demo floor's readings, one a minute on every tag, on the clock's own time.

    Answers the same question `Feed` does - what has arrived by `now` - and so
    stands in the trigger loop where a `Feed` would. Source time and decision time
    are one here: a demo is about now, which is what `Feed` exists to not assume.
    """

    def __init__(
        self, *, serviced: Callable[[], Serviced], start: datetime, every: timedelta = SAMPLE
    ) -> None:
        self._serviced = serviced
        self._every = every
        self._next = _on_the_minute(start)

    def due(self, now: datetime) -> list[Signal]:
        if self._next > now:
            return []
        serviced = self._serviced()
        arrived: list[Signal] = []
        while self._next <= now:
            for channel in DEMO_CHANNELS:
                rule = METRICS[channel.metric_name].rule_id
                last = serviced.get((channel.machine_id, rule))
                # A service later than this reading had not happened yet when it was
                # taken. It matters only for the backlog a restart hands over.
                if last is not None and last > self._next:
                    last = None
                arrived.append(sample(channel, self._next, last))
            self._next += self._every
        return arrived


def _on_the_minute(at: datetime) -> datetime:
    floored = at.replace(second=0, microsecond=0)
    return floored if floored == at else floored + SAMPLE
