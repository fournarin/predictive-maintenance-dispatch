"""A measured step's value as the screens receive it (ADR-148)."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel

from pdm.work import repo as work_repo


class Recorded(BaseModel):
    step: int
    kind: str
    value: float | None
    passed: bool | None
    unit: str | None
    min: float | None
    max: float | None
    out_of_spec: bool
    by: str
    at: datetime


def recorded(one: work_repo.StepReading) -> Recorded:
    return Recorded(
        step=one.step,
        kind=one.kind,
        value=one.value,
        passed=one.passed,
        unit=one.unit,
        min=one.min_value,
        max=one.max_value,
        out_of_spec=one.out_of_spec,
        by=one.recorded_by,
        at=one.recorded_at,
    )


class OnTheMachine(Recorded):
    """A measured step's latest value on one of a machine's orders."""

    ref: str


def on_the_machine(one: work_repo.StepReading) -> OnTheMachine:
    return OnTheMachine(ref=one.work_order_ref, **recorded(one).model_dump())
