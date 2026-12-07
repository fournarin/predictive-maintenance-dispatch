"""Which step comes next, on what the measured steps found (ADR-149).

A pure function of the order's snapshot and its recorded values: no model, no
clock, no database. The rules it follows are the approved steps' own
conditions, each quoting the manual's words, so the path a technician is sent
down is one an engineer read and approved (ADR-003).

Two safety choices are made here rather than left to a screen:

- A step whose condition cannot be decided yet - the value it reads was never
  recorded - is done, not skipped. Skipping is what needs a reason.
- Going back to measure again is capped (`safety.measure_attempts` in
  `policy.yaml`): when the value is still out of spec after that many
  recordings, the next step is an engineer, not another round (principle 5).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from enum import StrEnum

from pdm.contracts import PlaybookStep, StepOutcome


@dataclass(frozen=True)
class Found:
    """What a measured step found: the latest judgement and how many times it was recorded."""

    out_of_spec: bool
    times: int


class Then(StrEnum):
    STEP = "step"
    CLOSE = "close"
    ENGINEER = "engineer"


@dataclass(frozen=True)
class Next:
    """Where the technician goes after a step.

    `step` is the step to go to, or None to close. For ENGINEER it is where the
    procedure goes on once an engineer has been asked - the step after the
    loop, or None for closing - and `measured` is the step whose value would
    not come into spec. The way on is kept because the steps after a loop can
    be the ones that take the locks off (ADR-135): an engineer stop that left no
    path would leave a machine locked out.
    """

    then: Then
    step: int | None = None
    measured: int | None = None


def applies(steps: Sequence[PlaybookStep], number: int, found: Mapping[int, Found]) -> bool | None:
    """True to do the step, False to skip it, None when its value is not recorded yet."""
    rule = steps[number - 1].when
    if rule is None:
        return True
    decided = found.get(rule.step)
    if decided is None:
        return None
    return decided.out_of_spec == (rule.when is StepOutcome.OUT_OF_SPEC)


def skipped(steps: Sequence[PlaybookStep], found: Mapping[int, Found]) -> frozenset[int]:
    """The steps the recorded values say not to do, 1-based."""
    return frozenset(
        number for number in range(1, len(steps) + 1) if applies(steps, number, found) is False
    )


def after(
    steps: Sequence[PlaybookStep], at: int, found: Mapping[int, Found], *, attempts: int
) -> Next:
    """The step after `at`, or closing, or an engineer.

    Forward only, except where an approved step says to measure again; that
    loop ends when the value comes into spec (the step's own condition is then
    false) or when `attempts` recordings have been made.
    """
    if not 1 <= at <= len(steps):
        raise ValueError(f"the procedure has {len(steps)} steps, not step {at}")
    if attempts < 1:
        raise ValueError("at least one measurement is allowed")
    rule = steps[at - 1].when
    forward = _forward(steps, at, found)
    if rule is not None and rule.measure_again and applies(steps, at, found) is True:
        if found[rule.step].times >= attempts:
            return Next(Then.ENGINEER, forward, measured=rule.step)
        return Next(Then.STEP, rule.step)
    return Next(Then.CLOSE) if forward is None else Next(Then.STEP, forward)


def _forward(steps: Sequence[PlaybookStep], at: int, found: Mapping[int, Found]) -> int | None:
    """The next step after `at` that is not skipped, or None when none is left."""
    for number in range(at + 1, len(steps) + 1):
        if applies(steps, number, found) is not False:
            return number
    return None
