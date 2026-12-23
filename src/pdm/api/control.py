"""The shop floor and the shift, as the control room draws them (ADR-158).

One read for one picture: every machine where it stands on its line, what is
wrong with it, which open work order answers that and who is at it, and beside
it each person's shift as it has gone so far.

`/overview/line` folds the faults onto stations and keeps the worst, which is
right for a strip of lamps and wrong for a picture somebody points at: with four
robots at a station, three of them would have nothing to say. Nothing here is
computed that a row does not hold (ADR-050); a machine with no fault and no
order says so by carrying neither.
"""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict

from pdm.api.deps import Db, Plant, Rounds, requires
from pdm.contracts import (
    Finding,
    FindingKind,
    MachineId,
    Role,
    Severity,
    UserId,
    WorkOrder,
    WorkOrderOrigin,
    WorkOrderStatus,
)
from pdm.dispatch import minutes_left
from pdm.dispatch import repo as dispatch_repo
from pdm.platform.auth import repo as auth_repo
from pdm.platform.auth.domain import Account
from pdm.triggers import repo as findings
from pdm.work import repo as work
from pdm.work.domain import title

router = APIRouter(tags=["control"])

_DESK = (Role.SUPERVISOR, Role.ENGINEER)
_FROZEN = ConfigDict(frozen=True, extra="forbid")


class MachineState(StrEnum):
    """What a machine's mark says. A crossing outranks a forecast, and both
    outrank a report: a report on a machine that has also crossed is one trouble."""

    NORMAL = "normal"
    PREDICTED = "predicted"
    OVER_THRESHOLD = "over_threshold"
    REPORTED = "reported"


class MachineMark(BaseModel):
    model_config = _FROZEN

    machine_id: MachineId
    model: str
    state: MachineState = MachineState.NORMAL
    severity: Severity | None = None
    # The open order that answers it: the most severe, then the oldest.
    order_ref: str | None = None
    order_status: WorkOrderStatus | None = None
    title: str | None = None
    # Who has an open stretch of work on it now (ADR-025).
    at_it: tuple[str, ...] = ()
    # Who it was sent to and has not started it.
    sent_to: tuple[str, ...] = ()


class FloorStation(BaseModel):
    model_config = _FROZEN

    station_id: str
    seq: int
    name: str | None
    # What stands between this station and the next, in units (ADR-021).
    buffer_units: int
    bottleneck: bool
    machines: tuple[MachineMark, ...]


class FloorLine(BaseModel):
    model_config = _FROZEN

    line_id: str
    name: str | None
    takt_seconds: float
    carries: str | None = None
    # The station of another line this one delivers into, if the plant says so.
    feeds: str | None = None
    stations: tuple[FloorStation, ...]


class PlanMachine(BaseModel):
    model_config = _FROZEN

    machine_id: MachineId
    model: str
    state: MachineState = MachineState.NORMAL


class PlanStation(BaseModel):
    model_config = _FROZEN

    station_id: str
    seq: int
    name: str | None
    buffer_units: int
    bottleneck: bool
    machines: tuple[PlanMachine, ...]


class PlanLine(BaseModel):
    model_config = _FROZEN

    line_id: str
    name: str | None
    carries: str | None = None
    stations: tuple[PlanStation, ...]


class LinePlan(BaseModel):
    """Where every machine stands and whether something is wrong with it.

    What a phone needs to say "walk here", and nothing a lead's screen adds: no
    orders, no names of people, no shift. So every role may read it, where
    `/overview/floor` is a desk's.
    """

    model_config = _FROZEN

    lines: tuple[PlanLine, ...]


_UNDER_WAY = frozenset({WorkOrderStatus.IN_PROGRESS})


class Stretch(BaseModel):
    """One stretch of one person's shift: done, running, or offered to them."""

    model_config = _FROZEN

    ref: str
    machine_id: MachineId
    title: str
    state: str  # "done" | "now" | "held" | "offered"
    started_at: datetime | None = None
    ended_at: datetime | None = None
    # What the job was priced at. A running one is drawn to here as an estimate.
    estimated_minutes: int
    # How far a running one has got, and of how many, and about how many minutes
    # that leaves: the figure the round plans with (ADR-159). None when nothing says.
    step: int | None = None
    steps: int = 0
    left_minutes: int | None = None


class PersonOnShift(BaseModel):
    model_config = _FROZEN

    user: str
    name: str
    skills: tuple[str, ...]
    stretches: tuple[Stretch, ...] = ()


class Floor(BaseModel):
    model_config = _FROZEN

    at: datetime
    timezone: str
    shift_id: str | None = None
    shift_starts_at: datetime | None = None
    shift_ends_at: datetime | None = None
    lines: tuple[FloorLine, ...]
    people: tuple[PersonOnShift, ...] = ()


def state_of(live: list[Finding], orders: list[WorkOrder]) -> MachineState:
    """The one mark a machine wears, from what the record holds on it."""
    kinds = {one.kind for one in live} | {
        one.finding_kind for one in orders if one.finding_kind is not None
    }
    if FindingKind.DETECTED in kinds:
        return MachineState.OVER_THRESHOLD
    if FindingKind.PREDICTED in kinds:
        return MachineState.PREDICTED
    if any(one.origin is WorkOrderOrigin.MANUAL for one in orders):
        return MachineState.REPORTED
    # A planned job on a healthy machine is not trouble.
    return MachineState.NORMAL


@router.get("/line/plan", response_model=LinePlan)
def line_plan(
    conn: Db,
    plant: Plant,
    account: Annotated[Account, Depends(requires(*Role, action="read_line_plan"))],
) -> LinePlan:
    faults: dict[MachineId, list[Finding]] = {}
    for finding in findings.live(conn).values():
        faults.setdefault(finding.machine_id, []).append(finding)
    orders: dict[MachineId, list[WorkOrder]] = {}
    for _, order, _ in work.open_orders(conn):
        orders.setdefault(order.machine_id, []).append(order)
    return LinePlan(
        lines=tuple(
            PlanLine(
                line_id=str(line_id),
                name=line.name,
                carries=line.carries,
                stations=tuple(
                    PlanStation(
                        station_id=str(station.station_id),
                        seq=station.seq,
                        name=station.name,
                        buffer_units=station.buffer_units,
                        bottleneck=station.bottleneck_multiplier > 1.0,
                        machines=tuple(
                            PlanMachine(
                                machine_id=one,
                                model=str(plant.model_of(one)),
                                state=state_of(faults.get(one, []), orders.get(one, [])),
                            )
                            for one in station.machine_ids
                        ),
                    )
                    for station in sorted(plant.stations.values(), key=lambda s: s.seq)
                    if station.line_id == line_id
                ),
            )
            for line_id, line in plant.lines.items()
        )
    )


@router.get("/overview/floor", response_model=Floor)
def floor(
    conn: Db,
    plant: Plant,
    rounds: Rounds,
    account: Annotated[Account, Depends(requires(*_DESK, action="read_floor"))],
) -> Floor:
    names: dict[UserId, str] = {}

    def name(user: UserId) -> str:
        if user not in names:
            found = auth_repo.account(conn, user)
            names[user] = found.display_name if found is not None else str(user)
        return names[user]

    wording = plant.wording()

    def titled(order: WorkOrder) -> str:
        said = title(order, work.symptom_of(conn, order), wording)
        return said.removeprefix(f"{order.machine_id} ")

    faults: dict[MachineId, list[Finding]] = {}
    for finding in findings.live(conn).values():
        faults.setdefault(finding.machine_id, []).append(finding)
    opened = work.open_orders(conn)
    orders: dict[MachineId, list[tuple[str, WorkOrder]]] = {}
    # Trouble before planned work, then the most severe, then the oldest.
    for ref, order, _ in sorted(
        opened,
        key=lambda one: (
            one[1].origin is WorkOrderOrigin.SCHEDULED,
            -one[1].severity.rank,
            one[2],
            one[0],
        ),
    ):
        orders.setdefault(order.machine_id, []).append((ref, order))

    def mark(machine: MachineId) -> MachineMark:
        here = orders.get(machine, [])
        live = faults.get(machine, [])
        ref, order = here[0] if here else (None, None)
        return MachineMark(
            machine_id=machine,
            model=str(plant.model_of(machine)),
            state=state_of(live, [one for _, one in here]),
            severity=order.severity
            if order is not None
            else max((one.severity for one in live), key=lambda s: s.rank, default=None),
            order_ref=ref,
            order_status=order.status if order is not None else None,
            title=titled(order) if order is not None else None,
            at_it=tuple(
                name(one.user)
                for _, each in here
                for one in each.work_segments
                if one.ended_at is None
            ),
            sent_to=tuple(
                name(one.user)
                for _, each in here
                if each.status is WorkOrderStatus.ASSIGNED
                for one in each.assignees
            ),
        )

    lines = tuple(
        FloorLine(
            line_id=str(line_id),
            name=line.name,
            takt_seconds=line.takt_seconds,
            carries=line.carries,
            feeds=line.feeds,
            stations=tuple(
                FloorStation(
                    station_id=str(station.station_id),
                    seq=station.seq,
                    name=station.name,
                    buffer_units=station.buffer_units,
                    bottleneck=station.bottleneck_multiplier > 1.0,
                    machines=tuple(mark(one) for one in station.machine_ids),
                )
                for station in sorted(plant.stations.values(), key=lambda s: s.seq)
                if station.line_id == line_id
            ),
        )
        for line_id, line in plant.lines.items()
    )

    window = rounds.window()
    people: tuple[PersonOnShift, ...] = ()
    if window is not None:
        rostered = rounds.rostered_now(conn)
        stretches: dict[UserId, list[Stretch]] = {user: [] for user in rostered}
        closed = [(ref, order) for ref, _, order in work.closed_since(conn, window.starts_at)]
        for ref, order in [*closed, *((ref, order) for ref, order, _ in opened)]:
            reached = work.step_reached(conn, ref) if order.status in _UNDER_WAY else None
            for one in order.work_segments:
                if one.user not in stretches:
                    continue
                if one.ended_at is not None and one.ended_at <= window.starts_at:
                    continue
                stretches[one.user].append(
                    Stretch(
                        ref=ref,
                        machine_id=order.machine_id,
                        title=titled(order),
                        state="now" if one.ended_at is None else "done",
                        started_at=one.started_at,
                        ended_at=one.ended_at,
                        estimated_minutes=order.estimated_minutes,
                        step=reached,
                        steps=len(order.playbook_snapshot),
                        left_minutes=(
                            minutes_left(order, now=rounds.clock.now(), step=reached)
                            if one.ended_at is None
                            else None
                        ),
                    )
                )
        # What is next for them: sent and not started, then offered and not answered.
        for ref, order, _ in opened:
            waiting = {
                WorkOrderStatus.ASSIGNED: "held",
                WorkOrderStatus.PROPOSED: "offered",
            }.get(order.status)
            if waiting is None:
                continue
            for assignee in order.assignees:
                if assignee.user in stretches:
                    stretches[assignee.user].append(
                        Stretch(
                            ref=ref,
                            machine_id=order.machine_id,
                            title=titled(order),
                            state=waiting,
                            estimated_minutes=order.estimated_minutes,
                        )
                    )
        skill = plant.plant.skill_names
        order_of = {"done": 0, "now": 1, "held": 2, "offered": 3}
        people = tuple(
            sorted(
                (
                    PersonOnShift(
                        user=str(one.user),
                        name=name(one.user),
                        skills=tuple(sorted(skill.get(s, str(s)) for s in one.skills)),
                        stretches=tuple(
                            sorted(
                                stretches[one.user],
                                key=lambda s: (
                                    order_of[s.state],
                                    s.started_at or window.ends_at,
                                    s.ref,
                                ),
                            )
                        ),
                    )
                    for one in dispatch_repo.technicians(conn)
                    if one.user in stretches
                ),
                key=lambda person: (person.name, person.user),
            )
        )
    return Floor(
        at=rounds.clock.now(),
        timezone=plant.plant.timezone,
        shift_id=str(window.shift_id) if window is not None else None,
        shift_starts_at=window.starts_at if window is not None else None,
        shift_ends_at=window.ends_at if window is not None else None,
        lines=lines,
        people=people,
    )
