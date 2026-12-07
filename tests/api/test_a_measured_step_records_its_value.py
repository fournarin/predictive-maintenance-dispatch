"""A measured step records its value, over HTTP (ADR-148, PHASE-2 item 1).

The acceptance in PHASE-2.md: 7.5 entered against 4-6 mm is marked out of spec
by the server, the step cannot be passed without a value, and the value stays
on the order after it closes.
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
    FieldKind,
    MachineId,
    MachineModel,
    Playbook,
    PlaybookStatus,
    PlaybookStep,
    Role,
    Severity,
    SkillId,
    StepCondition,
    StepField,
    StepOutcome,
    SymptomCode,
    UserId,
)
from pdm.platform.auth.service import Authentication, LocalAccounts
from pdm.platform.clock import SimulatedClock
from pdm.platform.config import load_config
from pdm.platform.documents import DocumentLibrary
from pdm.platform.objects import FilesystemObjectStore
from pdm.playbooks import repo as playbooks
from pdm.work import WorkOrders
from tests.released import released

pytestmark = pytest.mark.db

NOW = datetime(2026, 3, 3, 8, 0, tzinfo=UTC)
R2000 = MachineModel("R-2000iC")
TECHNICIAN, OTHER, ENGINEER = UserId("tech-1"), UserId("tech-2"), UserId("eng-1")
PASSWORD = "correct horse battery staple"
CONFIG = load_config(Path("config"))
FALLBACK = {str(model): dict(rows) for model, rows in CONFIG.policy.fallback_minutes.items()}
DEFLECTION = (
    "Measure belt deflection at the midpoint of the longest span. "
    "Deflection must be 4 to 6 mm under 20 N of applied force."
)

IF_OUT = (
    "If deflection is outside that range, slacken the motor mount bolts, reset tension "
    "and measure it again."
)
IF_OUT_CHECK = "If deflection is outside that range, check that the belt runs quietly."


@pytest.fixture
def world(tmp_path: Path) -> Iterator[dict[str, Any]]:
    url = os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("DATABASE_URL is not set")
    clock = SimulatedClock(NOW)
    auth = Authentication(LocalAccounts(), clock)
    orders = WorkOrders(clock, fallback_minutes=FALLBACK)
    library = DocumentLibrary(FilesystemObjectStore(tmp_path), clock)
    with connect(url) as conn:
        conn.execute(
            "TRUNCATE work_order, finding, job, chunk, document_page, document, "
            "playbook, playbook_proposal, access_log, session, account CASCADE"
        )
        for user, role in (
            (TECHNICIAN, Role.TECHNICIAN),
            (OTHER, Role.TECHNICIAN),
            (ENGINEER, Role.ENGINEER),
        ):
            auth.create_account(
                conn, user=user, display_name=str(user), role=role, password=PASSWORD
            )
        manual = library.add(
            conn,
            content=b"%PDF-1.4 a manual",
            filename="r-2000ic.pdf",
            content_type="application/pdf",
            machine_model=R2000,
            title="R-2000iC Maintenance Manual",
            uploaded_by=ENGINEER,
        ).document_id
        steps = (
            PlaybookStep(text="Remove the belt guard.", source_doc=manual, page=4, confidence=0.9),
            PlaybookStep(
                text=DEFLECTION,
                source_doc=manual,
                page=4,
                confidence=0.9,
                field=StepField(
                    kind=FieldKind.NUMBER, unit="mm", min=4, max=6, source_text="4 to 6 mm"
                ),
            ),
            PlaybookStep(
                text="Run the axis and confirm it is quiet.",
                source_doc=manual,
                page=4,
                confidence=0.9,
                field=StepField(kind=FieldKind.PASS_FAIL),
            ),
            PlaybookStep(text="Refit the guard.", source_doc=manual, page=4, confidence=0.9),
            # ADR-149: done only when step 2's value is out of spec.
            PlaybookStep(
                text=IF_OUT,
                source_doc=manual,
                page=4,
                confidence=0.9,
                when=StepCondition(
                    step=2,
                    when=StepOutcome.OUT_OF_SPEC,
                    source_text="If deflection is outside that range",
                    measure_again=True,
                    again_text="measure it again",
                ),
            ),
            PlaybookStep(
                text="Run the axis for 20 minutes.", source_doc=manual, page=4, confidence=0.9
            ),
            # A measured step that applies only out of spec: skipped, it waits for no value.
            PlaybookStep(
                text=IF_OUT_CHECK,
                source_doc=manual,
                page=4,
                confidence=0.9,
                field=StepField(kind=FieldKind.PASS_FAIL),
                when=StepCondition(
                    step=2,
                    when=StepOutcome.OUT_OF_SPEC,
                    source_text="If deflection is outside that range",
                ),
            ),
        )
        playbooks.save_approved(
            conn,
            Playbook(
                symptom_code=SymptomCode("SYM-014"),
                machine_model=R2000,
                steps=steps,
                estimated_minutes=45,
                required_skill=SkillId("robot_mechanical"),
                source_doc=manual,
                page=4,
                status=PlaybookStatus.APPROVED,
                approved_by=ENGINEER,
                approved_at=NOW,
                approver_role=Role.ENGINEER,
            ),
            approved_by=ENGINEER,
            approved_at=NOW,
            approver_role=Role.ENGINEER,
        )
        ref = orders.from_report(
            conn,
            machine_id=MachineId("MC-012"),
            machine_model=R2000,
            severity=Severity.MEDIUM,
            reported_by=ENGINEER,
            description="belt squeals",
            symptom_code=SymptomCode("SYM-014"),
        ).ref
        released(conn, ref)
        conn.commit()
    pool = ConnectionPool(url, min_size=1, max_size=3, open=True)
    app = create_app(pool=pool, library=library, clock=clock)
    try:
        with TestClient(app) as client:
            client.post("/sessions", json={"user": str(TECHNICIAN), "password": PASSWORD})
            assert client.post(f"/work-orders/{ref}/accept").status_code == 200
            assert client.post(f"/work-orders/{ref}/start").status_code == 200
            yield {"client": client, "ref": ref, "clock": clock}
    finally:
        pool.close()


def _go(client: TestClient, ref: str, step: int) -> Any:
    return client.post(f"/work-orders/{ref}/progress", json={"step": step})


def _record(client: TestClient, ref: str, step: int, **body: object) -> Any:
    return client.post(f"/work-orders/{ref}/steps/{step}/reading", json=body)


def test_the_ticket_carries_the_range_and_its_quoted_words(world: dict[str, Any]) -> None:
    ticket = world["client"].get(f"/work-orders/{world['ref']}").json()
    field = ticket["steps"][1]["field"]
    assert (field["kind"], field["unit"], field["min"], field["max"]) == ("number", "mm", 4.0, 6.0)
    assert field["source_text"] in ticket["steps"][1]["text"]
    assert ticket["steps"][0]["field"] is None and ticket["readings"] == []


def test_a_measured_step_cannot_be_passed_without_its_value(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    refused = _go(client, ref, 3)
    assert refused.status_code == 409, refused.text
    assert "ขั้นที่ 2 ยังไม่ได้บันทึกค่า" in refused.text


def test_seven_and_a_half_against_four_to_six_is_out_of_spec(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    out = _record(client, ref, 2, value=7.5)
    assert out.status_code == 200, out.text
    assert out.json()["out_of_spec"] is True and out.json()["unit"] == "mm"
    # Out of spec is recorded, not a wall: the next step is the procedure's answer to it.
    assert _go(client, ref, 3).status_code == 200
    # Re-measured after re-tensioning: the latest value is the step's.
    again = _record(client, ref, 2, value=5.0)
    assert again.json()["out_of_spec"] is False
    readings = client.get(f"/work-orders/{ref}").json()["readings"]
    assert [(one["step"], one["value"], one["out_of_spec"]) for one in readings] == [
        (2, 5.0, False)
    ]


def test_a_failed_check_is_out_of_spec(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    assert _record(client, ref, 2, value=5).status_code == 200
    assert _go(client, ref, 3).status_code == 200
    assert _record(client, ref, 3, passed=False).json()["out_of_spec"] is True


@pytest.mark.parametrize(
    ("step", "body"),
    [
        (1, {"value": 5}),  # a checkbox step records nothing
        (2, {"passed": True}),  # a number step takes a number
        (2, {"value": 5, "passed": True}),  # never both
        (2, {}),  # nor neither
        (9, {"value": 5}),  # a step the order does not have
    ],
)
def test_the_wrong_kind_of_value_is_refused(
    world: dict[str, Any], step: int, body: dict[str, object]
) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    assert _record(client, ref, step, **body).status_code == 422


def test_a_step_not_yet_reached_takes_no_value(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _record(client, ref, 2, value=5).status_code == 409


def test_somebody_not_on_the_job_cannot_record(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    client.cookies.clear()
    client.post("/sessions", json={"user": str(OTHER), "password": PASSWORD})
    assert _record(client, ref, 2, value=5).status_code == 409


def test_the_value_stays_on_the_closed_order(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    assert _record(client, ref, 2, value=7.5).status_code == 200
    closed = client.post(
        f"/work-orders/{ref}/close",
        json={"outcome": "temporary_fix", "technician_feedback": "ปรับแล้วยังเกิน"},
    )
    assert closed.status_code == 200, closed.text
    readings = client.get(f"/work-orders/{ref}").json()["readings"]
    assert readings and readings[0]["value"] == 7.5 and readings[0]["out_of_spec"] is True


def test_the_value_is_on_the_machine_page(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    assert _record(client, ref, 2, value=7.5).status_code == 200
    client.cookies.clear()
    client.post("/sessions", json={"user": str(ENGINEER), "password": PASSWORD})
    machine = client.get("/machines/MC-012")
    assert machine.status_code == 200, machine.text
    readings = machine.json()["readings"]
    assert [(one["ref"], one["step"], one["value"], one["out_of_spec"]) for one in readings] == [
        (ref, 2, 7.5, True)
    ]


def test_fixed_is_refused_while_a_measured_step_has_no_value(world: dict[str, Any]) -> None:
    """The last measured step is not guarded by moving on, so closing guards it (review of #224)."""
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    assert _record(client, ref, 2, value=5).status_code == 200
    assert _go(client, ref, 4).status_code == 409  # step 3's check comes first
    assert _go(client, ref, 3).status_code == 200
    refused = client.post(f"/work-orders/{ref}/close", json={"outcome": "fixed"})
    assert refused.status_code == 422, refused.text
    assert "ขั้นที่ 3" in refused.json()["detail"]
    assert _record(client, ref, 3, passed=True).status_code == 200
    closed = client.post(f"/work-orders/{ref}/close", json={"outcome": "fixed"})
    assert closed.status_code == 200, closed.text


def test_a_closed_order_takes_no_value(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    closed = client.post(f"/work-orders/{ref}/close", json={"outcome": "not_fixed"})
    assert closed.status_code == 200, closed.text
    assert _record(client, ref, 2, value=5).status_code == 409


def test_a_recorded_value_is_never_changed_in_the_table(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    assert _record(client, ref, 2, value=7.5).status_code == 200
    with connect(os.environ["DATABASE_URL"]) as conn:
        for statement in ("UPDATE step_reading SET value = 5", "DELETE FROM step_reading"):
            with pytest.raises(Exception, match="never changed"):
                conn.execute(statement)
            conn.rollback()


def _route(client: TestClient, ref: str) -> list[tuple[int, Any, str, Any]]:
    route = client.get(f"/work-orders/{ref}").json()["route"]
    return [(one["step"], one["applies"], one["then"], one["to"]) for one in route]


def test_the_route_waits_for_the_value_it_reads(world: dict[str, Any]) -> None:
    """Before step 2 is measured, steps 5 and 7 are done, not skipped (ADR-149)."""
    client, ref = world["client"], world["ref"]
    assert _route(client, ref)[3:] == [
        (4, True, "step", 5),
        (5, None, "step", 6),
        (6, True, "step", 7),
        (7, None, "close", None),
    ]


def test_in_spec_skips_the_correction_and_out_of_spec_leads_to_it(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    assert _record(client, ref, 2, value=5).status_code == 200
    assert _route(client, ref)[3:] == [
        (4, True, "step", 6),
        (5, False, "step", 6),
        (6, True, "close", None),
        (7, False, "close", None),
    ]
    assert _record(client, ref, 2, value=7.5).status_code == 200
    assert _route(client, ref)[3:] == [
        (4, True, "step", 5),
        (5, True, "step", 2),  # measure again
        (6, True, "step", 7),
        (7, True, "close", None),
    ]


def test_a_skipped_measured_step_waits_for_no_value(world: dict[str, Any]) -> None:
    client, ref = world["client"], world["ref"]
    assert _go(client, ref, 2).status_code == 200
    assert _record(client, ref, 2, value=5).status_code == 200
    assert _go(client, ref, 3).status_code == 200
    assert _record(client, ref, 3, passed=True).status_code == 200
    assert _go(client, ref, 6).status_code == 200
    closed = client.post(f"/work-orders/{ref}/close", json={"outcome": "fixed"})
    assert closed.status_code == 200, closed.text


def test_the_value_from_before_a_loop_does_not_count(world: dict[str, Any]) -> None:
    """Sent back to measure again, the failed value cannot be carried round (review of item 2)."""
    client, ref, clock = world["client"], world["ref"], world["clock"]
    assert _go(client, ref, 2).status_code == 200
    assert _record(client, ref, 2, value=7.5).status_code == 200
    assert _go(client, ref, 3).status_code == 200
    assert _record(client, ref, 3, passed=True).status_code == 200
    assert _go(client, ref, 5).status_code == 200
    clock.advance(timedelta(minutes=5))
    assert _go(client, ref, 2).status_code == 200  # step 5 says: measure it again
    refused = _go(client, ref, 3)
    assert refused.status_code == 409 and "ขั้นที่ 2" in refused.json()["detail"]
    clock.advance(timedelta(minutes=1))
    assert _record(client, ref, 2, value=5).status_code == 200
    assert _go(client, ref, 3).status_code == 200
    assert client.get(f"/work-orders/{ref}").json()["route"][4]["applies"] is False


def test_the_engineer_stop_keeps_the_way_on(world: dict[str, Any]) -> None:
    client, ref, clock = world["client"], world["ref"], world["clock"]
    assert _go(client, ref, 2).status_code == 200
    for _ in range(3):
        clock.advance(timedelta(minutes=1))
        assert _record(client, ref, 2, value=7.5).status_code == 200
    step5 = client.get(f"/work-orders/{ref}").json()["route"][4]
    assert (step5["then"], step5["to"], step5["measured"]) == ("engineer", 6, 2)
