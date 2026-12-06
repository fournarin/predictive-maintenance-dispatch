"""The field a drafted step records, read from its own cited words (ADR-148)."""

from __future__ import annotations

import pytest

from pdm.contracts import FieldKind
from pdm.playbooks.fields import field_from_text

BELT = (
    "Measure belt deflection at the midpoint of the longest span. "
    "Deflection must be 4 to 6 mm under 20 N of applied force."
)


def test_the_belt_tolerance_becomes_a_measured_field_quoting_its_words() -> None:
    field = field_from_text(BELT)
    assert field is not None
    assert (field.kind, field.unit, field.min, field.max) == (FieldKind.NUMBER, "mm", 4.0, 6.0)
    assert field.source_text == "4 to 6 mm"
    assert field.source_text in BELT


@pytest.mark.parametrize(
    "text",
    [
        # A setting to apply is not a value to record.
        "Remove the belt guard. The guard is held by four M6 bolts torqued to 10 Nm.",
        # A limit with no range: which side is in spec is the approver's call.
        "Confirm the housing temperature settles below 70 degrees Celsius.",
        # Two measurements in one step: which one is entered is not a pattern's call.
        "Check that the voltage is 380-420 V and the current 2-4 A.",
        # A range with no request to measure is background.
        "The belt is rated for 4 to 6 mm of stretch over its life.",
        # A unit nobody listed: no field rather than a wrong one.
        "Measure the gap. It must be 4 to 6 furlongs.",
    ],
)
def test_anything_else_stays_a_checkbox(text: str) -> None:
    assert field_from_text(text) is None


def test_a_reversed_range_is_not_guessed_at() -> None:
    assert field_from_text("Measure the gap. It must be 6 to 4 mm.") is None


def test_a_rewording_that_drops_the_quoted_range_is_refused() -> None:
    from pdm.contracts import DocumentId, PlaybookStep
    from pdm.playbooks.domain import StepEdit, apply_edits

    step = PlaybookStep(
        text=BELT, source_doc=DocumentId("doc"), page=4, confidence=0.9, field=field_from_text(BELT)
    )
    kept = apply_edits((step,), (StepEdit(index=0, before=BELT, after=BELT + " Note it."),))
    assert kept[0].field == step.field
    with pytest.raises(ValueError, match="not in the step's cited words"):
        apply_edits((step,), (StepEdit(index=0, before=BELT, after="Measure the belt."),))
