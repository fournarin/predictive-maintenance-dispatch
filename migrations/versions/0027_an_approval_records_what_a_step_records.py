"""What an approval changed about what a step records (ADR-150, PHASE-2 item 3).

`edits` (0010) holds the approver's rewordings, and feeds the edit rate. This
column holds the rest: a field set, changed or removed, a condition read again
from new words - before and after, on the proposal row, because the playbook row
is overwritten on the next approval (ADR-018) and the question is asked months
later.
"""

from alembic import op

revision = "0027"
down_revision = "0026"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE playbook_proposal
            ADD COLUMN step_changes jsonb NOT NULL DEFAULT '[]'::jsonb,
            ADD CONSTRAINT only_applied_proposals_carry_step_changes CHECK (
                jsonb_array_length(step_changes) = 0 OR status = 'applied'
            )
        """
    )


def downgrade() -> None:
    """Not supported (ADR-031)."""
    raise NotImplementedError("downgrade is not supported (ADR-031)")
