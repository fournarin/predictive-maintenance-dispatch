"""Seeding works a plant's days through the real services and stops mid-shift (ADR-156).

A short run of the same simulation, rolled back at the end. What it holds is the
promise the demo makes: opened at any hour, it has jobs under way, a decision
waiting, and no fault that a healthy machine invented.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from psycopg import Connection, connect

from fixtures.demo_plant.days import STAGED, PlantDays
from pdm.contracts import WorkOrderStatus
from pdm.platform.clock import SimulatedClock
from pdm.platform.config import load_config
from pdm.signals.demo import DEMO_CHANNELS
from pdm.triggers import history
from pdm.workers.runtime.demo import last_serviced
from scripts.seed_demo_plant import approved_steps, manuals, people

pytestmark = pytest.mark.db

PLANT = load_config(Path("fixtures/plants/demo-body-shop"))
BACK = timedelta(days=7)
TABLES = (
    "account, technician, shift_assignment, document, playbook, playbook_proposal, "
    "work_order, finding, job, signal_reading, pm_task"
)

# Mid-shift, just into a shift, and in its first minutes, when the crew with jobs
# under way is the one before. Bangkok is UTC+7 and shifts start at 6, 14 and 22.
HOURS = {
    "mid-shift": datetime(2026, 12, 1, 3, 10, tzinfo=UTC),
    "an hour in": datetime(2026, 12, 1, 8, 0, tzinfo=UTC),
    "just started": datetime(2026, 12, 1, 15, 12, tzinfo=UTC),
}


@pytest.fixture(params=list(HOURS))
def seeded(
    request: pytest.FixtureRequest, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[tuple[Connection[Any], datetime]]:
    url = os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("DATABASE_URL is not set")
    monkeypatch.setenv("STORAGE_DIR", str(tmp_path))
    now = HOURS[request.param]
    with connect(url) as conn:
        conn.execute(f"TRUNCATE {TABLES} CASCADE")
        before = SimulatedClock(now - BACK)
        people(conn, PLANT, before)
        approved_steps(conn, PLANT, before, manuals(conn, before))
        PlantDays(conn, PLANT, now, weeks=BACK, live=timedelta(hours=9)).run()
        yield conn, now
        conn.rollback()


def _open(conn: Connection[Any], status: WorkOrderStatus) -> set[str]:
    rows = conn.execute("SELECT machine_id FROM work_order WHERE status = %s", (status.value,))
    return {str(row[0]) for row in rows.fetchall()}


def test_the_demo_opens_on_a_working_shift(seeded: tuple[Connection[Any], datetime]) -> None:
    """One test for one seeding, which is most of the time this takes."""
    conn, now = seeded

    # Jobs under way, and a decision waiting.
    under_way = {machine for (machine, _), one in STAGED.items() if one.at_step is not None}
    assert under_way <= _open(conn, WorkOrderStatus.IN_PROGRESS)
    assert {"MC-208", "MC-207"} <= _open(conn, WorkOrderStatus.PROPOSED)

    # Nothing dated after the demo opens.
    newest = conn.execute("SELECT max(created_at), max(closed_at) FROM work_order").fetchone()
    assert newest is not None and max(newest) <= now

    # No healthy machine was forecast to fail.
    wearing = {(str(one.machine_id), one.metric_name) for one in DEMO_CHANNELS if one.crosses_after}
    raised = conn.execute("SELECT machine_id, evidence->>'metric_name' FROM finding").fetchall()
    assert raised
    assert {(str(machine), str(metric)) for machine, metric in raised} <= wearing

    # The worker has a reading to carry on from, and a repair behind the sensors.
    last = history.newest(conn)
    assert last is not None and now - last <= timedelta(minutes=5)
    done = last_serviced(conn)
    assert done and max(done.values()) <= now
