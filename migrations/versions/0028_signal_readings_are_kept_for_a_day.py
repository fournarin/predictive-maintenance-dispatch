"""The readings themselves, kept for a bounded window (ADR-152, PHASE-2 item 5).

Until now only Findings were stored, so the machine page could show a value
beside its threshold but never how it got there. One row per reading, keyed by
the series and the source timestamp: a replay that hands the same reading over
twice writes it once. The runtime worker deletes what falls outside the window
in the same transaction as it writes, so the table stays bounded without a
sweeper of its own.
"""

from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE signal_reading (
            machine_id text NOT NULL,
            metric_name text NOT NULL,
            measured_at timestamptz NOT NULL,
            value double precision NOT NULL,
            unit text NOT NULL,
            PRIMARY KEY (machine_id, metric_name, measured_at)
        )
        """
    )


def downgrade() -> None:
    """Not supported (ADR-031)."""
    raise NotImplementedError("downgrade is not supported (ADR-031)")
