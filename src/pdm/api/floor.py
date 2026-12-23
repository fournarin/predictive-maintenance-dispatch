"""One machine, and the people on the shift, as the desk reads them (ADR-147, PLAN M9).

Two read-only routes for the screens the third generation adds. Neither
computes anything a screen could not check by hand: each field is a row, a
config entry or a count of rows, and an element with nothing behind it is left
out rather than filled (DATA-MAP sections 6 and 7). Neither is a way to assign
work: that goes through a round's proposal and the shift lead's answer only
(ADR-071), so there is no button behind these and no route to add one.
"""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from psycopg import Connection
from pydantic import BaseModel, ConfigDict

from pdm.api.deps import Db, Plant, Rounds, requires
from pdm.api.plant import MachineOnTheFloor, on_the_floor
from pdm.api.readings import OnTheMachine, on_the_machine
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
    WorkOutcome,
)
from pdm.dispatch import repo as dispatch_repo
from pdm.platform.auth import repo as auth_repo
from pdm.platform.auth.domain import Account
from pdm.platform.config import Config
from pdm.platform.documents import repo as documents
from pdm.platform.documents.domain import DocumentStatus
from pdm.triggers import history as kept
from pdm.triggers import repo as findings
from pdm.triggers.domain import trend_rule_id
from pdm.work import repo as work
from pdm.work.domain import title

router = APIRouter(tags=["floor"])

_DESK = (Role.SUPERVISOR, Role.ENGINEER)
_FROZEN = ConfigDict(frozen=True, extra="forbid")

# How many closed jobs the machine page lists. Ten is two screens of rows on a
# desk; older ones stay in the record and in the improvement loops.
HISTORY_ROWS = 10


class LiveFinding(BaseModel):
    """The open Finding a rule has raised on this machine, if any."""

    model_config = _FROZEN

    kind: FindingKind
    severity: Severity
    detected_at: datetime
    # The measured value the Finding recorded, when its evidence holds one.
    value: float | None = None
    eta: datetime | None = None


class Watched(BaseModel):
    """One rule `rules.yaml` runs on this machine's model, and what it says now."""

    model_config = _FROZEN

    rule_id: str
    component: str
    title: str | None
    metric_name: str
    metric_title: str | None
    comparison: str
    threshold: float
    severity: Severity
    safety_critical: bool
    live: LiveFinding | None = None


class TrendPoint(BaseModel):
    """One bucket of the kept readings: its start, and their mean or None if there were none."""

    model_config = _FROZEN

    t: datetime
    v: float | None


class Trend(BaseModel):
    """One measured quantity on this machine over the kept window (ADR-152).

    The threshold is the rule's own, so the chart compares the line against the
    number that raises a ticket. `eta` and `eta_confidence_minutes` come from an
    open forecast on the same quantity, when there is one: the chart draws the
    predicted crossing as a range, never as a point.

    `eta` is on the clock the plant decides by, which is what the caption's
    "about 10:40" means. The points are stamped with the time each reading was
    taken, which on a replayed or demo feed can be months behind. So the chart
    places the band at `eta_on_chart`: the same time ahead, measured from the
    reading the forecast was fitted on (ADR-028, ADR-152). It is null when the
    forecast does not say which reading that was.
    """

    model_config = _FROZEN

    metric_name: str
    metric_title: str | None
    unit: str | None
    comparison: str
    threshold: float
    points: tuple[TrendPoint, ...]
    eta: datetime | None = None
    eta_on_chart: datetime | None = None
    eta_confidence_minutes: int | None = None
    # When the newest reading was taken. A point carries its bucket's start,
    # which can be a quarter of an hour before the reading that ended it.
    last_at: datetime | None = None
    # When the readings went past the limit, while they still are.
    past_since: datetime | None = None


class OrderLine(BaseModel):
    model_config = _FROZEN

    ref: str
    title: str
    status: WorkOrderStatus
    severity: Severity
    origin: WorkOrderOrigin
    finding_kind: FindingKind | None = None


class PastLine(BaseModel):
    model_config = _FROZEN

    ref: str
    title: str
    closed_at: datetime
    outcome: WorkOutcome
    minutes: int
    by: tuple[str, ...]
    note: str | None = None


class PmLine(BaseModel):
    """A PM task on this machine: its definition from `plant.yaml`, its state from the table."""

    model_config = _FROZEN

    pm_task_ref: str
    title: str | None
    interval_hours: float
    due_at: datetime
    last_done_at: datetime | None = None


class ManualLine(BaseModel):
    model_config = _FROZEN

    document_id: str
    title: str
    edition: str | None
    filename: str


class MachineDetail(BaseModel):
    model_config = _FROZEN

    machine: MachineOnTheFloor
    components: tuple[str, ...]
    watched: tuple[Watched, ...]
    open: tuple[OrderLine, ...]
    history: tuple[PastLine, ...]
    # The latest value of each measured step on this machine's orders, newest
    # first (ADR-148): what was measured, against what, and whether it was in spec.
    readings: tuple[OnTheMachine, ...] = ()
    # Each watched quantity's kept readings (ADR-152); empty until a source has run.
    trends: tuple[Trend, ...] = ()
    pm: tuple[PmLine, ...]
    manuals: tuple[ManualLine, ...]


def _names(conn: Connection[Any], users: list[UserId]) -> tuple[str, ...]:
    """Display names; an id with no account shows as itself."""
    out = []
    for user in users:
        found = auth_repo.account(conn, user)
        out.append(found.display_name if found is not None else str(user))
    return tuple(out)


def _title(conn: Connection[Any], config: Config, order: WorkOrder) -> str:
    return title(order, work.symptom_of(conn, order), config.wording())


def _value(evidence: dict[str, object]) -> float | None:
    value = evidence.get("value")
    return float(value) if isinstance(value, int | float) and not isinstance(value, bool) else None


@router.get("/machines/{machine_id}", response_model=MachineDetail)
def machine_detail(
    machine_id: str,
    conn: Db,
    config: Plant,
    account: Annotated[Account, Depends(requires(*_DESK, action="read_machine"))],
) -> MachineDetail:
    """Everything the record holds about one machine, and nothing it does not.

    No run hours: nothing records them (DATA-MAP 6). The trend of each watched
    quantity comes from the readings the runtime worker keeps (ADR-152).
    """
    machine = MachineId(machine_id)
    try:
        model = config.model_of(machine)
    except KeyError as error:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"ไม่มีเครื่อง {machine_id} ในผังโรงงาน"
        ) from error

    live = findings.live(conn)
    watched = tuple(
        Watched(
            rule_id=str(rule.rule_id),
            component=str(rule.component),
            title=rule.title,
            metric_name=rule.metric_name,
            metric_title=rule.metric_title,
            comparison=rule.comparison,
            threshold=rule.threshold,
            severity=rule.severity,
            safety_critical=rule.safety_critical,
            live=(
                LiveFinding(
                    kind=found.kind,
                    severity=found.severity,
                    detected_at=found.detected_at,
                    value=_value(found.evidence),
                    eta=found.eta,
                )
                # A crossing first; failing that a forecast, which is filed under the
                # rule's trend id. Leaving it out had this page say nothing was
                # wrong beside the open job the forecast had raised.
                if (
                    found := live.get((machine, rule.rule_id))
                    or live.get((machine, trend_rule_id(rule)))
                )
                is not None
                else None
            ),
        )
        for rule in config.rules.rules
        if rule.machine_model == model
    )
    opened = tuple(
        OrderLine(
            ref=ref,
            title=_title(conn, config, order),
            status=order.status,
            severity=order.severity,
            origin=order.origin,
            finding_kind=order.finding_kind,
        )
        for ref, order in work.open_for_machine(conn, machine)
    )
    history = tuple(
        PastLine(
            ref=ref,
            title=_title(conn, config, order),
            closed_at=closed_at,
            # Never None on a closed row: the database refuses one.
            outcome=order.outcome or WorkOutcome.FIXED,
            minutes=order.actual_minutes,
            by=_names(conn, [one.user for one in order.assignees]),
            note=order.technician_feedback,
        )
        for ref, order, closed_at in work.closed_on_machine(
            conn, machine, besides="", limit=HISTORY_ROWS
        )
    )
    defined = {task.pm_task_ref: task for task in config.pm_tasks}
    pm = tuple(
        PmLine(
            pm_task_ref=str(task.pm_task_ref),
            title=defined[task.pm_task_ref].title if task.pm_task_ref in defined else None,
            interval_hours=task.interval.total_seconds() / 3600,
            due_at=task.due_at,
            last_done_at=task.last_done_at,
        )
        for task in sorted(work.pm_tasks(conn), key=lambda one: (one.due_at, one.pm_task_ref))
        if task.machine_id == machine
    )
    manuals = tuple(
        ManualLine(
            document_id=str(one.document_id),
            title=one.title,
            edition=one.edition,
            filename=one.filename,
        )
        for one in documents.for_model(conn, model, status=DocumentStatus.ACTIVE)
    )
    return MachineDetail(
        machine=on_the_floor(config, machine),
        trends=_trends(conn, config, machine, live),
        components=tuple(str(one) for one in config.components_of(model)),
        watched=watched,
        open=opened,
        history=history,
        readings=tuple(
            on_the_machine(one)
            for one in work.readings_on_machine(conn, machine, limit=HISTORY_ROWS)
        ),
        pm=pm,
        manuals=manuals,
    )


def _trends(
    conn: Connection[Any], config: Config, machine: MachineId, live: dict[Any, Any]
) -> tuple[Trend, ...]:
    """One chart per quantity a rule watches on this machine's model, if readings exist.

    Several rules can watch one quantity; the chart takes the first one's
    threshold, and the ETA of an open forecast on any of them.
    """
    model = config.model_of(machine)
    points = config.policy.triggers.history.chart_points
    rules_by_metric: dict[str, list[Any]] = {}
    for rule in config.rules.rules:
        if rule.machine_model == model:
            rules_by_metric.setdefault(rule.metric_name, []).append(rule)
    out = []
    for metric, rules in rules_by_metric.items():
        buckets = kept.series(conn, machine, metric, points=points)
        if not buckets:
            continue
        # A forecast is filed under the rule's trend id (ADR-043 section 4).
        forecast = next(
            (
                found
                for rule in rules
                if (found := live.get((machine, trend_rule_id(rule)))) is not None
                and found.kind is FindingKind.PREDICTED
            ),
            None,
        )
        out.append(
            Trend(
                metric_name=metric,
                metric_title=rules[0].metric_title,
                unit=kept.unit_of(conn, machine, metric),
                comparison=rules[0].comparison,
                threshold=rules[0].threshold,
                points=tuple(TrendPoint(t=b.start, v=b.value) for b in buckets),
                last_at=kept.last_at(conn, machine, metric),
                past_since=kept.past_since(
                    conn,
                    machine,
                    metric,
                    threshold=rules[0].threshold,
                    below=rules[0].comparison == "below",
                ),
                eta=forecast.eta if forecast is not None else None,
                eta_on_chart=_on_the_readings_clock(forecast),
                eta_confidence_minutes=(
                    round(forecast.eta_confidence.total_seconds() / 60)
                    if forecast is not None and forecast.eta_confidence is not None
                    else None
                ),
            )
        )
    return tuple(out)


def _on_the_readings_clock(forecast: Finding | None) -> datetime | None:
    """A forecast's ETA moved onto the clock its readings are stamped with.

    The forecast stores `eta` as decision time plus how far ahead the crossing
    is (ADR-028). Undo the first half: the same distance ahead of the reading
    the fit ended on.
    """
    if forecast is None or forecast.eta is None:
        return None
    measured = forecast.evidence.get("measured_at")
    if not isinstance(measured, str):
        return None
    try:
        reading = datetime.fromisoformat(measured)
    except ValueError:
        return None
    return reading + (forecast.eta - forecast.detected_at)


class Holding(BaseModel):
    """A job a technician holds now."""

    model_config = _FROZEN

    ref: str
    title: str
    status: WorkOrderStatus
    machine_id: str
    # Where the steps have got to (ADR-134), when the technician has moved on from step 1.
    step_reached: int | None = None
    steps: int
    # When this person's open stretch of work began; None when nobody is on it now.
    working_since: datetime | None = None


class TechnicianView(BaseModel):
    model_config = _FROZEN

    user: str
    name: str
    skills: tuple[str, ...]
    on_shift: bool
    holding: tuple[Holding, ...]
    # Jobs a round has proposed to this person and the shift lead has not answered.
    proposed: int


@router.get("/technicians", response_model=list[TechnicianView])
def technicians(
    conn: Db,
    config: Plant,
    rounds: Rounds,
    account: Annotated[Account, Depends(requires(*_DESK, action="read_technicians"))],
) -> list[TechnicianView]:
    """Every active technician: on the shift running now or not, what they hold,
    and what is proposed to them.

    "Working" is an open work segment (ADR-025). There is no break record, so
    nobody is ever shown as on a break (DATA-MAP 7).
    """
    rostered = rounds.rostered_now(conn)
    skill_names = {str(skill): name for skill, name in config.plant.skill_names.items()}
    held: dict[UserId, list[Holding]] = {}
    for ref, order, _created in work.open_orders(conn):
        # A proposal names somebody and gives them nothing: until the shift lead
        # says yes they are free (ADR-071). It is counted below, as `proposed`.
        if order.status is WorkOrderStatus.PROPOSED:
            continue
        for assignee in order.assignees:
            open_segment = next(
                (
                    one.started_at
                    for one in order.work_segments
                    if one.user == assignee.user and one.ended_at is None
                ),
                None,
            )
            held.setdefault(assignee.user, []).append(
                Holding(
                    ref=ref,
                    title=_title(conn, config, order),
                    status=order.status,
                    machine_id=str(order.machine_id),
                    step_reached=work.step_reached(conn, ref),
                    steps=len(order.playbook_snapshot),
                    working_since=open_segment,
                )
            )
    proposed: dict[UserId, int] = {}
    for one in dispatch_repo.pending_proposals(conn):
        for assignee in one.assignees:
            proposed[assignee.user] = proposed.get(assignee.user, 0) + 1
    people = [one for one in dispatch_repo.technicians(conn) if one.active]
    views = [
        TechnicianView(
            user=str(one.user),
            name=_names(conn, [one.user])[0],
            skills=tuple(sorted(skill_names.get(str(skill), str(skill)) for skill in one.skills)),
            on_shift=one.user in rostered,
            holding=tuple(held.get(one.user, ())),
            proposed=proposed.get(one.user, 0),
        )
        for one in people
    ]
    # On the shift first, then by name, so the list reads the same on every visit.
    return sorted(views, key=lambda view: (not view.on_shift, view.name, view.user))
