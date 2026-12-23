"""The machine page and the crew list (ADR-147, PLAN M9), read-only.

What these assert is what the two screens rest on:

  * **one machine, from the records and the config only.** The rules watching
    its model, the reading an open Finding carries beside the rule's own
    threshold, its open and closed jobs, and nothing invented for a machine with
    no record (no run hours: DATA-MAP 6), and a trend only where readings were
    kept (ADR-152), with a silent stretch left as a gap;
  * **the crew from the roster and the work.** Who is on the shift now, what
    each holds, whether a stretch of work is open, how many proposals wait on
    them - and no break state, because nothing records a break (DATA-MAP 7);
  * **desk only.** A technician or an operator is refused, and nothing here
    assigns work (ADR-071).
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
from pdm.contracts import (
    ComponentLabel,
    Finding,
    FindingKind,
    MachineId,
    MachineModel,
    Role,
    RuleId,
    Severity,
    ShiftAssignment,
    ShiftId,
    Signal,
    SkillId,
    SymptomCode,
    Technician,
    UserId,
    WorkOrderStatus,
    WorkOutcome,
)
from pdm.dispatch import repo as dispatch_repo
from pdm.dispatch.service import Confirmations, DispatchRounds
from pdm.platform.auth.service import Authentication, LocalAccounts
from pdm.platform.clock import SimulatedClock
from pdm.platform.config import load_config
from pdm.platform.documents import DocumentLibrary
from pdm.platform.objects import FilesystemObjectStore
from pdm.triggers import history as kept
from pdm.triggers import repo as triggers
from pdm.work import WorkOrders
from pdm.work import repo as work

pytestmark = pytest.mark.db

NOW = datetime(2026, 3, 3, 8, 0, tzinfo=UTC)  # 15:00 in Bangkok: the afternoon shift
AFTERNOON = ShiftId("afternoon")
MACHINE = MachineId("MC-012")
QUIET = MachineId("MC-001")
R2000 = MachineModel("R-2000iC")
PASSWORD = "correct horse battery staple"
CONFIG = load_config(Path("config"))
FALLBACK = {str(model): dict(rows) for model, rows in CONFIG.policy.fallback_minutes.items()}
ON_SHIFT = UserId("tech-1")
OFF_SHIFT = UserId("tech-2")
PEOPLE = {
    ON_SHIFT: ("Somchai", Role.TECHNICIAN),
    OFF_SHIFT: ("Wichai", Role.TECHNICIAN),
    UserId("sup-1"): ("Anan", Role.SUPERVISOR),
    UserId("eng-1"): ("Pim", Role.ENGINEER),
    UserId("op-1"): ("Malee", Role.OPERATOR),
}
SKILL = SkillId("robot_mechanical")


@pytest.fixture
def database_url() -> str:
    url = os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("DATABASE_URL is not set")
    return url


@pytest.fixture
def clock() -> SimulatedClock:
    return SimulatedClock(NOW)


@pytest.fixture
def world(database_url: str, clock: SimulatedClock) -> Iterator[dict[str, Any]]:
    """MC-012 with a hot motor, one job being worked, one closed last week, and
    one waiting for the shift lead; MC-001 with nothing at all."""
    auth = Authentication(LocalAccounts(), clock)
    orders = WorkOrders(clock, fallback_minutes=FALLBACK)
    with connect(database_url) as conn:
        conn.execute(
            "TRUNCATE work_order, dispatch_proposal, ticket_delivery, work_order_override, "
            "finding, job, pm_task, shift_assignment, technician, access_log, session, "
            "account, signal_reading CASCADE"
        )
        for user, (name, role) in PEOPLE.items():
            auth.create_account(conn, user=user, display_name=name, role=role, password=PASSWORD)
        for user in (ON_SHIFT, OFF_SHIFT):
            dispatch_repo.add_technician(
                conn,
                Technician(user=user, skills=frozenset({SKILL})),
                known_skills={SKILL},
                now=NOW,
            )
        dispatch_repo.assign_to_shift(
            conn,
            ShiftAssignment(
                shift_id=AFTERNOON, on_date=NOW.date(), technician=ON_SHIFT, available_minutes=480
            ),
        )

        past = orders.from_report(
            conn,
            machine_id=MACHINE,
            machine_model=R2000,
            severity=Severity.MEDIUM,
            reported_by=UserId("sup-1"),
            description="belt squeal",
        ).ref
        assert work.close(
            conn,
            past,
            status=WorkOrderStatus.CLOSED,
            outcome=WorkOutcome.FIXED,
            now=NOW - timedelta(days=7),
        )

        triggers.raise_finding(
            conn,
            Finding(
                machine_id=MACHINE,
                component=ComponentLabel("belt_motor"),
                symptom_code=SymptomCode("SYM-014"),
                severity=Severity.HIGH,
                rule_id=RuleId("R-motor-temp-high"),
                detected_at=NOW - timedelta(minutes=20),
                evidence={"value": 91.5, "threshold": 85.0},
                kind=FindingKind.DETECTED,
            ),
        )

        working = orders.from_report(
            conn,
            machine_id=MACHINE,
            machine_model=R2000,
            severity=Severity.HIGH,
            reported_by=UserId("sup-1"),
            description="grinding noise",
        ).ref
        report = DispatchRounds(clock, CONFIG).run(conn)
        assert report.proposed == (working,)
        Confirmations(clock).confirm(conn, working, by=UserId("sup-1"), role=Role.SUPERVISOR)
        orders.accept(conn, working, user=ON_SHIFT)
        orders.start(conn, working, user=ON_SHIFT)

        waiting = orders.from_report(
            conn,
            machine_id=MACHINE,
            machine_model=R2000,
            severity=Severity.LOW,
            reported_by=UserId("sup-1"),
            description="loose guard",
            distinct_from=(working,),
        ).ref
        conn.commit()

    pool = ConnectionPool(database_url, min_size=1, max_size=3, open=True)
    try:
        yield {"pool": pool, "past": past, "working": working, "waiting": waiting}
    finally:
        pool.close()


@pytest.fixture
def client(world: dict[str, Any], clock: SimulatedClock, tmp_path: Path) -> Iterator[TestClient]:
    app = create_app(
        pool=world["pool"],
        library=DocumentLibrary(FilesystemObjectStore(tmp_path), clock),
        clock=clock,
    )
    with TestClient(app) as test_client:
        yield test_client


def _as(client: TestClient, user: str) -> TestClient:
    response = client.post("/sessions", json={"user": user, "password": PASSWORD})
    assert response.status_code == 201, response.text
    return client


class TestOneMachine:
    def test_the_rules_on_its_model_with_the_reading_beside_the_threshold(
        self, client: TestClient
    ) -> None:
        body = _as(client, "sup-1").get(f"/machines/{MACHINE}").json()

        assert body["machine"]["machine_id"] == str(MACHINE)
        assert body["machine"]["model"] == str(R2000)
        expected = {str(rule.rule_id) for rule in CONFIG.rules.rules if rule.machine_model == R2000}
        assert {one["rule_id"] for one in body["watched"]} == expected
        (hot,) = [one for one in body["watched"] if one["live"] is not None]
        assert hot["rule_id"] == "R-motor-temp-high"
        assert hot["threshold"] == 85.0, "the rule's own threshold, from rules.yaml"
        assert hot["live"]["value"] == 91.5, "the value the Finding recorded"
        assert body["components"] == [str(one) for one in CONFIG.components_of(R2000)]

    def test_its_open_and_closed_jobs_from_the_record(
        self, client: TestClient, world: dict[str, Any]
    ) -> None:
        body = _as(client, "eng-1").get(f"/machines/{MACHINE}").json()

        assert {one["ref"] for one in body["open"]} == {world["working"], world["waiting"]}
        (past,) = body["history"]
        assert past["ref"] == world["past"]
        assert past["outcome"] == "fixed"
        assert all(one["title"].startswith(str(MACHINE)) for one in body["open"])

    def test_a_machine_with_no_record_has_empty_lists_not_invented_ones(
        self, client: TestClient
    ) -> None:
        body = _as(client, "sup-1").get(f"/machines/{QUIET}").json()

        assert body["open"] == [] and body["history"] == []
        assert all(one["live"] is None for one in body["watched"])
        assert "run_hours" not in body and "trend" not in body

    def test_a_machine_not_in_the_layout_is_a_404_that_says_so(self, client: TestClient) -> None:
        response = _as(client, "sup-1").get("/machines/MC-999")

        assert response.status_code == 404
        assert "MC-999" in response.json()["detail"]


class TestTheTrend:
    """The kept readings on the machine page (ADR-152, PHASE-2 item 5)."""

    def _keep(self, database_url: str, values: list[tuple[timedelta, float]]) -> None:
        with connect(database_url) as conn:
            kept.record(
                conn,
                [
                    Signal(
                        timestamp=NOW + offset,
                        machine_id=MACHINE,
                        metric_name="motor_temp_c",
                        value=value,
                        unit="degC",
                    )
                    for offset, value in values
                ],
                keep=timedelta(hours=CONFIG.policy.triggers.history.keep_hours),
            )
            conn.commit()

    def test_the_readings_beside_the_rules_threshold_with_a_silence_left_as_a_gap(
        self, client: TestClient, database_url: str
    ) -> None:
        early = [(timedelta(minutes=-240 + m), 70.0) for m in range(0, 60, 5)]
        late = [(timedelta(minutes=-60 + m), 80.0 + m / 10) for m in range(0, 61, 5)]
        self._keep(database_url, early + late)

        body = _as(client, "sup-1").get(f"/machines/{MACHINE}").json()

        (trend,) = body["trends"]
        assert trend["metric_name"] == "motor_temp_c"
        assert trend["unit"] == "degC"
        assert trend["threshold"] == 85.0, "the rule's own threshold, from rules.yaml"
        points = trend["points"]
        assert len(points) == CONFIG.policy.triggers.history.chart_points
        assert points[0]["v"] == 70.0
        # The newest reading's own time, not its bucket's start.
        assert datetime.fromisoformat(trend["last_at"]) == NOW
        # Two silent hours in a four-hour window: half the buckets are empty, none invented.
        assert sum(1 for p in points if p["v"] is None) >= len(points) // 2 - 1
        assert trend["eta"] is None and trend["eta_confidence_minutes"] is None

    def test_an_open_forecast_puts_its_crossing_on_the_chart(
        self, client: TestClient, database_url: str
    ) -> None:
        self._keep(database_url, [(timedelta(minutes=-m), 84.0 - m / 30) for m in range(0, 120, 5)])
        with connect(database_url) as conn:
            triggers.raise_finding(
                conn,
                Finding(
                    machine_id=MACHINE,
                    component=ComponentLabel("servo_axis_1"),
                    symptom_code=SymptomCode("SYM-021"),
                    severity=Severity.MEDIUM,
                    rule_id=RuleId("R-servo-current-high/trend"),
                    detected_at=NOW,
                    evidence={},
                    kind=FindingKind.PREDICTED,
                    eta=NOW + timedelta(hours=2),
                    eta_confidence=timedelta(minutes=30),
                ),
            )
            kept.record(
                conn,
                [
                    Signal(
                        timestamp=NOW - timedelta(minutes=m),
                        machine_id=MACHINE,
                        metric_name="servo_current_a",
                        value=10.0,
                        unit="A",
                    )
                    for m in range(0, 60, 5)
                ],
                keep=timedelta(hours=24),
            )
            conn.commit()

        body = _as(client, "eng-1").get(f"/machines/{MACHINE}").json()

        by_metric = {one["metric_name"]: one for one in body["trends"]}
        assert by_metric["servo_current_a"]["eta_confidence_minutes"] == 30
        assert by_metric["servo_current_a"]["eta"].startswith("2026-03-03T10:00")
        assert by_metric["motor_temp_c"]["eta"] is None
        assert by_metric["servo_current_a"]["eta_on_chart"] is None, (
            "a forecast that does not say which reading it was fitted on gets no band"
        )
        # The rule it was forecast on says so too: a page that lists the open job and
        # then "no abnormal signal" is two answers to one question.
        (watched,) = [one for one in body["watched"] if one["metric_name"] == "servo_current_a"]
        assert watched["live"]["kind"] == "predicted"
        assert watched["live"]["eta"].startswith("2026-03-03T10:00")

    def test_the_band_is_placed_on_the_readings_clock_not_the_plants(
        self, client: TestClient, database_url: str
    ) -> None:
        # A replayed feed: readings stamped in January, the plant deciding in March.
        taken = NOW - timedelta(days=60)
        with connect(database_url) as conn:
            kept.record(
                conn,
                [
                    Signal(
                        timestamp=taken - timedelta(minutes=m),
                        machine_id=MACHINE,
                        metric_name="servo_current_a",
                        value=10.0 - m / 60,
                        unit="A",
                    )
                    for m in range(0, 60, 5)
                ],
                keep=timedelta(hours=24),
            )
            triggers.raise_finding(
                conn,
                Finding(
                    machine_id=MACHINE,
                    component=ComponentLabel("servo_axis_1"),
                    symptom_code=SymptomCode("SYM-021"),
                    severity=Severity.MEDIUM,
                    rule_id=RuleId("R-servo-current-high/trend"),
                    detected_at=NOW,
                    evidence={"measured_at": taken.isoformat()},
                    kind=FindingKind.PREDICTED,
                    eta=NOW + timedelta(hours=2),
                    eta_confidence=timedelta(minutes=30),
                ),
            )
            conn.commit()

        body = _as(client, "eng-1").get(f"/machines/{MACHINE}").json()

        (trend,) = (one for one in body["trends"] if one["metric_name"] == "servo_current_a")
        assert datetime.fromisoformat(trend["eta"]) == NOW + timedelta(hours=2), (
            "the caption still reads the plant's clock"
        )
        on_chart = datetime.fromisoformat(trend["eta_on_chart"])
        assert on_chart == taken + timedelta(hours=2), "two hours after the last reading"
        last = datetime.fromisoformat(trend["points"][-1]["t"])
        assert on_chart - last < timedelta(hours=3), "beside the line, not two months off"

    def test_a_machine_with_no_kept_readings_has_no_chart(self, client: TestClient) -> None:
        body = _as(client, "sup-1").get(f"/machines/{QUIET}").json()

        assert body["trends"] == []


def _open_orders(database_url: str) -> list[tuple[str, WorkOrderStatus, datetime]]:
    with connect(database_url) as conn:
        return [(ref, order.status, created) for ref, order, created in work.open_orders(conn)]


class TestTheCrew:
    def test_who_is_on_shift_what_they_hold_and_whether_they_are_on_it(
        self, client: TestClient, world: dict[str, Any]
    ) -> None:
        crew = _as(client, "sup-1").get("/technicians").json()

        assert [one["user"] for one in crew] == [str(ON_SHIFT), str(OFF_SHIFT)], (
            "on the shift first"
        )
        on, off = crew
        assert on["on_shift"] is True and off["on_shift"] is False
        (held,) = on["holding"]
        assert held["ref"] == world["working"]
        assert held["working_since"] is not None, "an open work segment is 'working'"
        assert off["holding"] == []
        assert "on_break" not in on, "nothing records a break, so nothing says one"

    def test_proposals_waiting_on_the_shift_lead_are_counted_per_person(
        self, client: TestClient, world: dict[str, Any], clock: SimulatedClock, database_url: str
    ) -> None:
        with connect(database_url) as conn:
            DispatchRounds(clock, CONFIG).run(conn)
            conn.commit()
        crew = _as(client, "sup-1").get("/technicians").json()
        pending = {one["user"]: one["proposed"] for one in crew}

        with connect(database_url) as conn:
            (count,) = conn.execute(
                "SELECT count(*) FROM dispatch_proposal WHERE state = 'pending'"
            ).fetchone() or (0,)
        assert sum(pending.values()) == count and count > 0
        # Offered is not held: nobody has said yes, so their hands are as free as before.
        offered = {
            ref for ref, order, _ in _open_orders(database_url) if order == WorkOrderStatus.PROPOSED
        }
        assert offered
        assert not offered & {held["ref"] for one in crew for held in one["holding"]}


class TestDeskOnly:
    @pytest.mark.parametrize("user", ["tech-1", "op-1"])
    def test_the_floor_roles_are_refused(self, client: TestClient, user: str) -> None:
        _as(client, user)
        assert client.get(f"/machines/{MACHINE}").status_code == 403
        assert client.get("/technicians").status_code == 403
