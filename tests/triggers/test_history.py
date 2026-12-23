"""The chart's readings: stored once, bounded by source time, gaps kept as gaps (ADR-152)."""

from __future__ import annotations

import os
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from psycopg import Connection, connect

from pdm.contracts import MachineId, Signal
from pdm.triggers import history

pytestmark = pytest.mark.db

T0 = datetime(2026, 3, 3, 0, 0, tzinfo=UTC)
MOTOR = MachineId("MC-001")
PUMP = MachineId("MC-002")


@pytest.fixture
def conn() -> Iterator[Connection[Any]]:
    url = os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("DATABASE_URL is not set")
    connection = connect(url)
    try:
        connection.execute("TRUNCATE signal_reading")
        yield connection
    finally:
        connection.rollback()
        connection.close()


def _reading(at: datetime, value: float, machine: MachineId = MOTOR) -> Signal:
    return Signal(
        timestamp=at, machine_id=machine, metric_name="motor_temp_c", value=value, unit="degC"
    )


def _count(conn: Connection[Any], machine: MachineId = MOTOR) -> int:
    row = conn.execute(
        "SELECT count(*) FROM signal_reading WHERE machine_id = %s", (str(machine),)
    ).fetchone()
    assert row is not None
    return int(row[0])


class TestStorageIsBounded:
    def test_a_day_of_minute_readings_never_keeps_more_than_the_window(
        self, conn: Connection[Any]
    ) -> None:
        keep = timedelta(hours=6)
        for hour in range(24):
            batch = [_reading(T0 + timedelta(hours=hour, minutes=m), 70.0) for m in range(60)]
            history.record(conn, batch, keep=keep)
            # Six hours of minute readings, plus the reading exactly on the boundary.
            assert _count(conn) <= 6 * 60 + 1
        oldest = conn.execute("SELECT min(measured_at) FROM signal_reading").fetchone()
        assert oldest is not None
        assert oldest[0] >= T0 + timedelta(hours=23, minutes=59) - keep

    def test_the_window_is_per_series(self, conn: Connection[Any]) -> None:
        """A pump that stopped reporting keeps its window; newer motor readings don't evict it."""
        history.record(conn, [_reading(T0, 50.0, PUMP)], keep=timedelta(hours=1))
        history.record(conn, [_reading(T0 + timedelta(hours=5), 70.0)], keep=timedelta(hours=1))
        assert _count(conn, PUMP) == 1

    def test_a_reading_handed_over_twice_is_stored_once(self, conn: Connection[Any]) -> None:
        batch = [_reading(T0 + timedelta(minutes=m), 70.0) for m in range(5)]
        assert history.record(conn, batch, keep=timedelta(hours=1)) == 5
        assert history.record(conn, batch, keep=timedelta(hours=1)) == 0
        assert _count(conn) == 5

    def test_a_window_must_be_positive(self, conn: Connection[Any]) -> None:
        with pytest.raises(ValueError):
            history.record(conn, [_reading(T0, 70.0)], keep=timedelta(0))


class TestTheChartsSeries:
    def test_an_hour_with_no_readings_is_a_gap_not_a_line(self, conn: Connection[Any]) -> None:
        before = [_reading(T0 + timedelta(minutes=m), 70.0) for m in range(0, 60, 5)]
        after = [_reading(T0 + timedelta(hours=2, minutes=m), 80.0) for m in range(0, 61, 5)]
        history.record(conn, before + after, keep=timedelta(hours=24))

        buckets = history.series(conn, MOTOR, "motor_temp_c", points=12)
        assert len(buckets) == 12
        values = [b.value for b in buckets]
        assert values[0] == pytest.approx(70.0)
        assert values[-1] == pytest.approx(80.0)
        # Three hours in fifteen-minute buckets: the silent hour from 01:00 to 02:00
        # is buckets 4 to 7, and every other bucket holds readings.
        assert values[4:8] == [None, None, None, None]
        assert all(v is not None for v in values[:4] + values[8:])

    def test_buckets_average_their_readings(self, conn: Connection[Any]) -> None:
        history.record(
            conn,
            [
                _reading(T0, 60.0),
                _reading(T0 + timedelta(minutes=1), 80.0),
                _reading(T0 + timedelta(minutes=10), 90.0),
            ],
            keep=timedelta(hours=1),
        )
        buckets = history.series(conn, MOTOR, "motor_temp_c", points=2)
        assert [b.value for b in buckets] == [pytest.approx(70.0), pytest.approx(90.0)]
        assert buckets[0].start == T0

    def test_nothing_stored_is_an_empty_series(self, conn: Connection[Any]) -> None:
        assert history.series(conn, MOTOR, "motor_temp_c", points=10) == ()


class TestWhenTheLimitWasPassed:
    """The run of readings past the limit that is still going, to the reading."""

    def _since(self, conn: Connection[Any], *values: float) -> datetime | None:
        readings = [_reading(T0 + timedelta(minutes=m), v) for m, v in enumerate(values)]
        history.record(conn, readings, keep=timedelta(hours=24))
        return history.past_since(conn, MOTOR, "motor_temp_c", threshold=85.0, below=False)

    def test_it_is_the_first_reading_of_the_run_still_going(self, conn: Connection[Any]) -> None:
        assert self._since(conn, 80, 90, 80, 91, 92) == T0 + timedelta(minutes=3)

    def test_a_run_that_ended_is_not_one(self, conn: Connection[Any]) -> None:
        assert self._since(conn, 80, 90, 80) is None

    def test_the_limit_itself_is_not_past_it(self, conn: Connection[Any]) -> None:
        assert self._since(conn, 85, 85) is None

    def test_a_switch_is_past_its_limit_below_it(self, conn: Connection[Any]) -> None:
        readings = [_reading(T0 + timedelta(minutes=m), v) for m, v in enumerate([1, 1, 0, 0])]
        history.record(conn, readings, keep=timedelta(hours=24))
        assert history.past_since(
            conn, MOTOR, "motor_temp_c", threshold=1.0, below=True
        ) == T0 + timedelta(minutes=2)
