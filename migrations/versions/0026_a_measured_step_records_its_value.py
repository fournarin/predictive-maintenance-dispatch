"""What a measured step recorded (ADR-148, PHASE-2 item 1).

One row per recording, never updated: a technician who re-measures after
re-tensioning adds a row, and the latest is the step's value. The range is
copied from the order's snapshot at the moment of recording so the row proves
what the value was judged against even if nobody can read the snapshot later;
`out_of_spec` is computed from that range by the service, never typed.
"""

from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE step_reading (
            reading_id bigserial PRIMARY KEY,
            work_order_ref text NOT NULL REFERENCES work_order (work_order_ref),
            step integer NOT NULL CHECK (step >= 1),
            kind text NOT NULL CHECK (kind IN ('number', 'pass_fail')),
            value double precision,
            passed boolean,
            unit text,
            min_value double precision,
            max_value double precision,
            out_of_spec boolean NOT NULL,
            recorded_by text NOT NULL,
            recorded_at timestamptz NOT NULL,
            CHECK ((kind = 'number') = (value IS NOT NULL)),
            CHECK ((kind = 'pass_fail') = (passed IS NOT NULL)),
            CHECK (min_value IS NULL OR max_value IS NULL OR min_value <= max_value)
        )
        """
    )
    op.execute(
        "CREATE INDEX step_reading_by_order ON step_reading (work_order_ref, step, recorded_at)"
    )
    # Append-only by the schema, not by habit: a recorded value is the evidence
    # that a step was done, the same argument as the frozen snapshot (0006).
    op.execute("""
        CREATE FUNCTION refuse_to_change_a_step_reading() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION
                'a recorded value is evidence and is never changed; '
                're-measuring adds a row (ADR-148)'
                USING ERRCODE = 'restrict_violation';
        END;
        $$ LANGUAGE plpgsql
    """)
    op.execute("""
        CREATE TRIGGER step_reading_is_append_only
        BEFORE UPDATE OR DELETE ON step_reading
        FOR EACH ROW EXECUTE FUNCTION refuse_to_change_a_step_reading()
    """)


def downgrade() -> None:
    """Not supported (ADR-031)."""
    raise NotImplementedError("downgrade is not supported (ADR-031)")
