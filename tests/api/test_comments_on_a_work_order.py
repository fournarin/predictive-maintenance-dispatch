"""Comments on a work order (ADR-153, PHASE-2 item 6).

* **written by the crew, read on the ticket.** A technician, a shift lead or
  an engineer can write; an operator cannot. The ticket carries every
  comment, oldest first, under the writer's name;
* **never changed.** There is no route to edit or delete one, and the schema
  refuses an UPDATE or DELETE even from inside the database;
* **only while the job is open**, and never an empty or runaway line.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import connect
from psycopg_pool import ConnectionPool

from pdm.api.app import create_app
from pdm.contracts import (
    MachineId,
    MachineModel,
    Role,
    Severity,
    UserId,
    WorkOrderStatus,
    WorkOutcome,
)
from pdm.platform.auth.service import Authentication, LocalAccounts
from pdm.platform.clock import SimulatedClock
from pdm.platform.config import load_config
from pdm.platform.documents import DocumentLibrary
from pdm.platform.objects import FilesystemObjectStore
from pdm.work import WorkOrders
from pdm.work import repo as work
from pdm.work.service import COMMENT_LIMIT

pytestmark = pytest.mark.db

NOW = datetime(2026, 3, 3, 8, 0, tzinfo=UTC)
R2000 = MachineModel("R-2000iC")
PASSWORD = "correct horse battery staple"
CONFIG = load_config(Path("config"))
FALLBACK = {str(model): dict(rows) for model, rows in CONFIG.policy.fallback_minutes.items()}
PEOPLE = {
    UserId("tech-1"): ("Somchai", Role.TECHNICIAN),
    UserId("sup-1"): ("Anan", Role.SUPERVISOR),
    UserId("eng-1"): ("Pim", Role.ENGINEER),
    UserId("op-1"): ("Malee", Role.OPERATOR),
}


@pytest.fixture
def world(tmp_path: Path) -> Iterator[dict[str, Any]]:
    url = os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("DATABASE_URL is not set")
    clock = SimulatedClock(NOW)
    auth = Authentication(LocalAccounts(), clock)
    orders = WorkOrders(clock, fallback_minutes=FALLBACK)
    with connect(url) as conn:
        conn.execute("TRUNCATE work_order, finding, job, access_log, session, account CASCADE")
        for user, (name, role) in PEOPLE.items():
            auth.create_account(conn, user=user, display_name=name, role=role, password=PASSWORD)
        ref = orders.from_report(
            conn,
            machine_id=MachineId("MC-012"),
            machine_model=R2000,
            severity=Severity.MEDIUM,
            reported_by=UserId("sup-1"),
            description="belt squeals",
        ).ref
        conn.commit()
    pool = ConnectionPool(url, min_size=1, max_size=3, open=True)
    app = create_app(
        pool=pool, library=DocumentLibrary(FilesystemObjectStore(tmp_path), clock), clock=clock
    )
    try:
        with TestClient(app) as client:
            yield {"client": client, "ref": ref, "clock": clock, "url": url}
    finally:
        pool.close()


def _say(client: TestClient, ref: str, text: str) -> Any:
    return client.post(f"/work-orders/{ref}/comments", json={"text": text})


def _as(client: TestClient, user: str) -> TestClient:
    response = client.post("/sessions", json={"user": user, "password": PASSWORD})
    assert response.status_code == 201, response.text
    return client


class TestWrittenAndRead:
    def test_the_crew_writes_and_the_ticket_shows_it_under_their_name_oldest_first(
        self, world: dict[str, Any]
    ) -> None:
        client, ref, clock = world["client"], world["ref"], world["clock"]

        first = _as(client, "sup-1").post(
            f"/work-orders/{ref}/comments", json={"text": "  Spare belt is in bay 3.  "}
        )
        assert first.status_code == 201, first.text
        assert first.json()["author_name"] == "Anan"
        assert first.json()["text"] == "Spare belt is in bay 3."

        clock.advance(timedelta(minutes=5))
        second = _as(client, "tech-1").post(
            f"/work-orders/{ref}/comments", json={"text": "Got it, on my way."}
        )
        assert second.status_code == 201, second.text

        ticket = client.get(f"/work-orders/{ref}").json()
        assert [(c["author_name"], c["text"]) for c in ticket["comments"]] == [
            ("Anan", "Spare belt is in bay 3."),
            ("Somchai", "Got it, on my way."),
        ]
        assert ticket["comments"][1]["at"] > ticket["comments"][0]["at"]

    def test_an_operator_follows_the_job_but_does_not_write_on_it(
        self, world: dict[str, Any]
    ) -> None:
        response = _as(world["client"], "op-1").post(
            f"/work-orders/{world['ref']}/comments", json={"text": "Is it fixed yet?"}
        )
        assert response.status_code == 403


class TestRefused:
    @pytest.mark.parametrize("text", ["", "   ", "x" * (COMMENT_LIMIT + 1)])
    def test_an_empty_or_runaway_line(self, world: dict[str, Any], text: str) -> None:
        response = _as(world["client"], "eng-1").post(
            f"/work-orders/{world['ref']}/comments", json={"text": text}
        )
        assert response.status_code == 422
        assert response.json()["detail"], "the refusal says why, in a sentence"

    def test_a_closed_job_takes_no_more_comments(self, world: dict[str, Any]) -> None:
        with connect(world["url"]) as conn:
            assert work.close(
                conn,
                world["ref"],
                status=WorkOrderStatus.CLOSED,
                outcome=WorkOutcome.FIXED,
                now=NOW,
            )
            conn.commit()
        response = _say(_as(world["client"], "tech-1"), world["ref"], "One more thing")
        assert response.status_code == 409

    def test_a_job_that_does_not_exist_is_a_404(self, world: dict[str, Any]) -> None:
        response = _as(world["client"], "tech-1").post(
            "/work-orders/WO-NOPE/comments", json={"text": "hello"}
        )
        assert response.status_code == 404


class TestNeverChanged:
    def test_there_is_no_route_to_edit_or_delete_a_comment(self, world: dict[str, Any]) -> None:
        client = _as(world["client"], "sup-1")
        client.post(f"/work-orders/{world['ref']}/comments", json={"text": "first"})
        assert (
            client.put(f"/work-orders/{world['ref']}/comments", json={"text": "edited"}).status_code
            == 405
        )
        assert client.delete(f"/work-orders/{world['ref']}/comments").status_code == 405

    @pytest.mark.parametrize(
        "statement",
        ["UPDATE work_order_comment SET body = 'edited'", "DELETE FROM work_order_comment"],
    )
    def test_the_schema_refuses_a_change_from_inside_the_database(
        self, world: dict[str, Any], statement: str
    ) -> None:
        _as(world["client"], "sup-1").post(
            f"/work-orders/{world['ref']}/comments", json={"text": "first"}
        )
        with connect(world["url"]) as conn, pytest.raises(psycopg.errors.RestrictViolation):
            conn.execute(statement)
