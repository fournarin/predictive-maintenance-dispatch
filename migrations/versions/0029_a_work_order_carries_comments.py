"""Comments on a work order (ADR-153, PHASE-2 item 6).

A line someone wrote on the job: who, when, what. Append-only by the schema,
like the readings (0026): nobody edits a comment, their own or anyone else's,
because a comment is what the next person read and acted on. A correction is a
new comment.
"""

from alembic import op

revision = "0029"
down_revision = "0028"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE work_order_comment (
            comment_id bigserial PRIMARY KEY,
            work_order_ref text NOT NULL REFERENCES work_order (work_order_ref),
            author text NOT NULL,
            written_at timestamptz NOT NULL,
            body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 1000)
        )
        """
    )
    op.execute(
        "CREATE INDEX work_order_comment_by_order"
        " ON work_order_comment (work_order_ref, written_at)"
    )
    op.execute("""
        CREATE FUNCTION refuse_to_change_a_comment() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION
                'a comment is what the next person read and is never changed; '
                'a correction is a new comment (ADR-153)'
                USING ERRCODE = 'restrict_violation';
        END;
        $$ LANGUAGE plpgsql
    """)
    op.execute("""
        CREATE TRIGGER work_order_comment_is_append_only
        BEFORE UPDATE OR DELETE ON work_order_comment
        FOR EACH ROW EXECUTE FUNCTION refuse_to_change_a_comment()
    """)


def downgrade() -> None:
    """Not supported (ADR-031)."""
    raise NotImplementedError("downgrade is not supported (ADR-031)")
