"""The control room's one read: every machine, and the shift beside it (ADR-158).

Three properties carry the picture:

  * **a machine wears one mark, and the worst fact about it chooses it**: a
    crossing over a forecast, either over a report, and planned work none;
  * **the shift is what the record holds**: finished stretches where they
    happened, a running one still open, an unanswered offer last;
  * **what the picture cannot know it leaves empty**, rather than drawing a
    machine as healthy by saying so.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from psycopg import connect
from psycopg_pool import ConnectionPool

from pdm.api.app import create_app
from pdm.api.control import MachineState, state_of
from pdm.contracts import (
    ComponentLabel,
    Finding,
    FindingKind,
    FindingRef,
    MachineId,
    MachineModel,
    Role,
    RuleId,
    Severity,
    ShiftAssignment,
    ShiftId,
    SkillId,
    SymptomCode,
    Technician,
    UserId,
    WorkOrder,
    WorkOrderOrigin,
    WorkOrderStatus,
)
from pdm.dispatch import repo as dispatch_repo
from pdm.dispatch.service import DispatchRounds
from pdm.platform.auth.service import Authentication, LocalAccounts
from pdm.platform.clock import SimulatedClock
from pdm.platform.config import load_config
from pdm.platform.documents import DocumentLibrary
from pdm.platform.objects import FilesystemObjectStore
from pdm.triggers import repo as triggers
from pdm.work import WorkOrders

NOW = datetime(2026, 3, 3, 8, 0, tzinfo=UTC)  # the afternoon shift in Bangkok
R2000 = MachineModel("R-2000iC")
BUFFERED = MachineId("MC-001")
QUIET = MachineId("MC-004")
BOTTLENECK = MachineId("MC-012")
TECH = UserId("tech-1")
PASSWORD = "correct horse battery staple"
CONFIG = load_config(Path("config"))


def _finding(machine: MachineId, kind: FindingKind) -> Finding:
    ahead = kind is FindingKind.PREDICTED
    return Finding(
        machine_id=machine,
        component=ComponentLabel("belt_motor"),
        symptom_code=SymptomCode("SYM-014"),
        severity=Severity.HIGH,
        rule_id=RuleId("R-motor-temp-high/trend" if ahead else "R-motor-temp-high"),
        detected_at=NOW,
        evidence={"value": 91.0, "threshold": 85.0},
        kind=kind,
        eta=NOW + timedelta(hours=6) if ahead else None,
        eta_confidence=timedelta(hours=2) if ahead else None,
    )


def _order(origin: WorkOrderOrigin) -> WorkOrder:
    return WorkOrder(
        origin=origin,
        finding_ref=FindingRef("F-1") if origin is WorkOrderOrigin.CONDITION else None,
        machine_id=BUFFERED,
        severity=Severity.LOW,
        estimated_minutes=30,
        reason="because a test said so",
        status=WorkOrderStatus.QUEUED,
    )


class TestTheMarkAMachineWears:
    def test_nothing_on_it_is_normal(self) -> None:
        assert state_of([], []) is MachineState.NORMAL

    def test_a_crossing_outranks_a_forecast_and_a_report(self) -> None:
        live = [_finding(BUFFERED, FindingKind.PREDICTED), _finding(BUFFERED, FindingKind.DETECTED)]
        assert state_of(live, [_order(WorkOrderOrigin.MANUAL)]) is MachineState.OVER_THRESHOLD

    def test_a_forecast_outranks_a_report(self) -> None:
        live = [_finding(BUFFERED, FindingKind.PREDICTED)]
        assert state_of(live, [_order(WorkOrderOrigin.MANUAL)]) is MachineState.PREDICTED

    def test_a_report_alone_is_reported(self) -> None:
        assert state_of([], [_order(WorkOrderOrigin.MANUAL)]) is MachineState.REPORTED


@pytest.fixture
def database_url() -> str:
    url = os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("DATABASE_URL is not set")
    return url


@pytest.fixture
def client(database_url: str, tmp_path: Path) -> Iterator[TestClient]:
    """A crossing on the bottleneck, a report beside it, and a round that has offered both."""
    clock = SimulatedClock(NOW)
    auth = Authentication(LocalAccounts(), clock)
    orders = WorkOrders(clock, fallback_minutes={str(R2000): dict.fromkeys(Severity, 60)})
    with connect(database_url) as conn:
        conn.execute(
            "TRUNCATE work_order, dispatch_proposal, work_order_override, finding, job, "
            "shift_assignment, technician, access_log, session, account CASCADE"
        )
        for user, name, role in (
            (TECH, "Somchai", Role.TECHNICIAN),
            (UserId("sup-1"), "Anan", Role.SUPERVISOR),
        ):
            auth.create_account(conn, user=user, display_name=name, role=role, password=PASSWORD)
        dispatch_repo.add_technician(
            conn,
            Technician(user=TECH, skills=frozenset({SkillId("robot_mechanical")})),
            known_skills={SkillId("robot_mechanical")},
            now=NOW,
        )
        dispatch_repo.assign_to_shift(
            conn,
            ShiftAssignment(
                shift_id=ShiftId("afternoon"),
                on_date=NOW.date(),
                technician=TECH,
                available_minutes=480,
            ),
        )
        crossed = _finding(BOTTLENECK, FindingKind.DETECTED)
        orders.from_finding(
            conn,
            crossed,
            finding_ref=triggers.raise_finding(conn, crossed),
            machine_model=R2000,
        )
        orders.from_report(
            conn,
            machine_id=BUFFERED,
            machine_model=R2000,
            severity=Severity.MEDIUM,
            reported_by=UserId("sup-1"),
            description="grinding noise",
        )
        DispatchRounds(clock, CONFIG).run(conn)
        conn.commit()

    pool = ConnectionPool(database_url, min_size=1, max_size=3, open=True)
    app = create_app(
        pool=pool, library=DocumentLibrary(FilesystemObjectStore(tmp_path), clock), clock=clock
    )
    with TestClient(app) as test_client:
        yield test_client
    pool.close()


def _sign_in(client: TestClient, user: str) -> None:
    answered = client.post("/sessions", json={"user": user, "password": PASSWORD})
    assert answered.status_code == 201, answered.text


def _machines(floor: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {
        machine["machine_id"]: machine
        for line in floor["lines"]
        for station in line["stations"]
        for machine in station["machines"]
    }


@pytest.mark.db
class TestTheFloorOverHttp:
    def test_every_machine_in_the_plant_is_on_it_once(self, client: TestClient) -> None:
        _sign_in(client, "sup-1")
        floor = client.get("/overview/floor").json()

        drawn = [
            m["machine_id"] for ln in floor["lines"] for s in ln["stations"] for m in s["machines"]
        ]
        assert sorted(drawn) == sorted(
            str(one) for station in CONFIG.stations.values() for one in station.machine_ids
        )

    def test_a_mark_carries_the_order_that_answers_it(self, client: TestClient) -> None:
        _sign_in(client, "sup-1")
        machines = _machines(client.get("/overview/floor").json())

        assert machines[BOTTLENECK]["state"] == "over_threshold"
        assert machines[BOTTLENECK]["order_ref"] is not None
        assert machines[BUFFERED]["state"] == "reported"
        assert machines[QUIET] == {
            "machine_id": QUIET,
            "model": machines[QUIET]["model"],
            "state": "normal",
            "severity": None,
            "order_ref": None,
            "order_status": None,
            "title": None,
            "at_it": [],
            "sent_to": [],
        }

    def test_an_offer_is_on_the_shift_until_it_is_started(self, client: TestClient) -> None:
        _sign_in(client, "sup-1")
        ref = _machines(client.get("/overview/floor").json())[BOTTLENECK]["order_ref"]

        def of(ref: str) -> dict[str, Any]:
            (person,) = client.get("/overview/floor").json()["people"]
            assert person["name"] == "Somchai"
            return next(one for one in person["stretches"] if one["ref"] == ref)

        assert of(ref)["state"] == "offered"
        assert client.post(f"/dispatch/proposals/{ref}/confirm").status_code == 201
        assert of(ref)["state"] == "held"
        assert _machines(client.get("/overview/floor").json())[BOTTLENECK]["sent_to"] == ["Somchai"]

        client.delete("/sessions")
        _sign_in(client, str(TECH))
        assert client.post(f"/work-orders/{ref}/start").status_code == 200
        client.delete("/sessions")
        _sign_in(client, "sup-1")

        running = of(ref)
        assert running["state"] == "now"
        assert running["started_at"] is not None
        assert running["ended_at"] is None
        # No steps on this job, so there is no telling how far it has got.
        assert (running["step"], running["steps"]) == (None, 0)
        # Just begun, so what is left is the estimate, as the round counts it (ADR-159).
        assert running["left_minutes"] == running["estimated_minutes"]
        assert _machines(client.get("/overview/floor").json())[BOTTLENECK]["at_it"] == ["Somchai"]

    def test_a_technician_is_not_served_it(self, client: TestClient) -> None:
        _sign_in(client, str(TECH))
        assert client.get("/overview/floor").status_code == 403

    def test_a_technician_is_served_the_plan_and_nothing_about_people(
        self, client: TestClient
    ) -> None:
        """The phone draws where the machine stands (ADR-161): places and states only."""
        _sign_in(client, str(TECH))
        answered = client.get("/line/plan")

        assert answered.status_code == 200, answered.text
        machines = _machines(answered.json())
        assert len(machines) == sum(len(one.machine_ids) for one in CONFIG.stations.values())
        assert machines[BOTTLENECK]["state"] == "over_threshold"
        assert set(machines[BOTTLENECK]) == {"machine_id", "model", "state"}
        for private in ("Somchai", "WO-", "grinding"):
            assert private not in answered.text

    def test_the_plan_asks_for_a_session(self, client: TestClient) -> None:
        assert client.get("/line/plan").status_code == 401
