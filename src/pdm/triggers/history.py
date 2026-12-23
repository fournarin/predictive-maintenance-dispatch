"""The readings behind a chart, kept for a bounded window (ADR-152).

Two functions and no state. `record` runs inside the runtime worker's tick, so
a reading is stored in the same transaction as the Findings it produced, and it
trims each series it touched back to `keep` before returning. `series` is what
the machine page reads: the kept window averaged into equal buckets.

**A bucket with no reading is None, never an interpolated value.** The chart
draws None as a break (web/lib/v3/spark.ts), so an hour the sensor said nothing
shows as an hour of nothing. Drawing a straight line across it would claim the
machine was measured when it was not, which is the gap PHASE-2 item 5 names.

Time here is source time, the signal's own timestamp (ADR-028), so the window
is the last `keep` of what the sensor reported, not of the wall clock: a replay
of March data keeps March, and a source that stops does not empty its chart.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from psycopg import Connection

from pdm.contracts import MachineId, Signal


@dataclass(frozen=True, slots=True)
class Bucket:
    """The mean of the readings in [start, start + width), or None if there were none."""

    start: datetime
    value: float | None


def record(conn: Connection[Any], signals: Sequence[Signal], *, keep: timedelta) -> int:
    """Store the readings and trim each series they belong to. Returns rows written.

    A reading already stored (same series, same timestamp) is skipped: a feed can
    hand a backlog over again after a restart, and the first copy is the reading.
    """
    if keep <= timedelta(0):
        raise ValueError("a history window must be positive")
    if not signals:
        return 0
    with conn.cursor() as cur:
        cur.executemany(
            """
            INSERT INTO signal_reading (machine_id, metric_name, measured_at, value, unit)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT DO NOTHING
            """,
            [(str(s.machine_id), s.metric_name, s.timestamp, s.value, s.unit) for s in signals],
        )
        written = cur.rowcount if cur.rowcount >= 0 else 0
        touched = sorted({(str(s.machine_id), s.metric_name) for s in signals})
        cur.execute(
            """
            DELETE FROM signal_reading AS r
            USING (
                SELECT machine_id, metric_name, max(measured_at) AS newest
                FROM signal_reading
                WHERE (machine_id, metric_name) IN (
                    SELECT * FROM unnest(%s::text[], %s::text[])
                )
                GROUP BY machine_id, metric_name
            ) AS n
            WHERE r.machine_id = n.machine_id
              AND r.metric_name = n.metric_name
              AND r.measured_at < n.newest - %s
            """,
            ([m for m, _ in touched], [k for _, k in touched], keep),
        )
    return written


def recent(conn: Connection[Any], *, within: timedelta) -> list[Signal]:
    """Every series' last stretch of kept readings, oldest first within each.

    What a restarted trigger loop refills its trend windows from (ADR-155). Each
    series is measured back from its own newest reading, not from the clock: a
    replayed export's readings are weeks old and are still the last ones.
    """
    rows = conn.execute(
        """
        SELECT r.measured_at, r.machine_id, r.metric_name, r.value, r.unit
        FROM signal_reading AS r
        JOIN (
            SELECT machine_id, metric_name, max(measured_at) AS newest
            FROM signal_reading GROUP BY machine_id, metric_name
        ) AS n USING (machine_id, metric_name)
        WHERE r.measured_at >= n.newest - %s
        ORDER BY r.machine_id, r.metric_name, r.measured_at
        """,
        (within,),
    ).fetchall()
    return [
        Signal(
            timestamp=at, machine_id=MachineId(machine), metric_name=metric, value=value, unit=unit
        )
        for at, machine, metric, value, unit in rows
    ]


def newest(conn: Connection[Any]) -> datetime | None:
    """When the last kept reading was taken, on any series, or None if none is kept."""
    row = conn.execute("SELECT max(measured_at) FROM signal_reading").fetchone()
    return row[0] if row else None


def series(
    conn: Connection[Any], machine_id: MachineId, metric_name: str, *, points: int
) -> tuple[Bucket, ...]:
    """The kept window of one series as `points` equal buckets, oldest first.

    Empty when nothing is stored. The window runs from the oldest kept reading
    to the newest, so the buckets are as narrow as the data allows.
    """
    if points < 2:
        raise ValueError("a chart needs at least two points")
    # One statement: the window's ends and each bucket's mean come back
    # together, so a reading that lands between two queries cannot put a
    # bucket outside the span, and a day of one-second readings is averaged
    # in the database instead of shipped row by row.
    rows = conn.execute(
        """
        WITH ends AS (
            SELECT min(measured_at) AS first, max(measured_at) AS last
            FROM signal_reading
            WHERE machine_id = %(machine)s AND metric_name = %(metric)s
        )
        SELECT ends.first, ends.last,
               CASE WHEN ends.last = ends.first THEN 0
                    ELSE least(
                        %(points)s - 1,
                        floor(
                            extract(epoch FROM r.measured_at - ends.first) * %(points)s
                            / extract(epoch FROM ends.last - ends.first)
                        )::int
                    )
               END AS slot,
               avg(r.value)
        FROM signal_reading AS r CROSS JOIN ends
        WHERE r.machine_id = %(machine)s AND r.metric_name = %(metric)s
        GROUP BY ends.first, ends.last, slot
        ORDER BY slot
        """,
        {"machine": str(machine_id), "metric": metric_name, "points": points},
    ).fetchall()
    if not rows:
        return ()
    first: datetime = rows[0][0]
    last: datetime = rows[0][1]
    if last <= first:
        return (Bucket(first, float(rows[0][3])),)
    width = (last - first) / points
    means = {int(slot): float(mean) for _, _, slot, mean in rows}
    return tuple(Bucket(first + width * i, means.get(i)) for i in range(points))


def unit_of(conn: Connection[Any], machine_id: MachineId, metric_name: str) -> str | None:
    """The unit the newest stored reading of a series was sent in, if any."""
    row = conn.execute(
        """
        SELECT unit FROM signal_reading
        WHERE machine_id = %s AND metric_name = %s
        ORDER BY measured_at DESC LIMIT 1
        """,
        (str(machine_id), metric_name),
    ).fetchone()
    return str(row[0]) if row else None


def last_at(conn: Connection[Any], machine_id: MachineId, metric_name: str) -> datetime | None:
    """When the newest stored reading of a series was taken, if there is one."""
    row = conn.execute(
        "SELECT max(measured_at) FROM signal_reading WHERE machine_id = %s AND metric_name = %s",
        (str(machine_id), metric_name),
    ).fetchone()
    return row[0] if row else None


def past_since(
    conn: Connection[Any], machine_id: MachineId, metric_name: str, *, threshold: float, below: bool
) -> datetime | None:
    """When the run of readings past the limit that is still going began, if one is.

    Read from the readings and not from the chart's buckets: a bucket carries its
    own start, which put a door's warning minutes before the reading that gave it.
    """
    row = conn.execute(
        """
        WITH one AS (
            SELECT measured_at,
                   CASE WHEN %(below)s THEN value < %(limit)s ELSE value > %(limit)s END AS past
            FROM signal_reading
            WHERE machine_id = %(machine)s AND metric_name = %(metric)s
        )
        SELECT min(measured_at) FROM one
        WHERE measured_at > coalesce(
            (SELECT max(measured_at) FROM one WHERE NOT past), '-infinity'::timestamptz
        )
        """,
        {"below": below, "limit": threshold, "machine": str(machine_id), "metric": metric_name},
    ).fetchone()
    return row[0] if row else None
