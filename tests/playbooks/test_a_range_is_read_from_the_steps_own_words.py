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
        # A sequence of settings is not a tolerance (review of #224).
        "Torque bolts 1 to 4 to 25 Nm and check that none has moved.",
        # A comma decimal is not read, so its tail is not taken for a figure.
        "Check that the gap is 1,2 to 5 mm.",
        # A sign it would drop: -5 read as 5 makes every value but 5 out of spec.
        "Verify that the temperature is -5 to 5 °C.",
        # A part label.
        "Check that fuse F2-10 A is fitted.",
        # "and" without "between" is two figures.
        "Check that the gap is 6 and 8 mm.",
    ],
)
def test_anything_else_stays_a_checkbox(text: str) -> None:
    assert field_from_text(text) is None


def test_between_and_joins_a_range() -> None:
    field = field_from_text("Check that the gap is between 6 and 8 mm.")
    assert field is not None and (field.min, field.max, field.source_text) == (6, 8, "6 and 8 mm")


def test_a_reversed_range_is_not_guessed_at() -> None:
    assert field_from_text("Measure the gap. It must be 6 to 4 mm.") is None


def test_a_rewording_reads_the_range_again_from_the_approvers_words() -> None:
    from pdm.contracts import DocumentId, PlaybookStep
    from pdm.playbooks.domain import StepEdit, apply_edits

    step = PlaybookStep(
        text=BELT, source_doc=DocumentId("doc"), page=4, confidence=0.9, field=field_from_text(BELT)
    )
    kept = apply_edits((step,), (StepEdit(index=0, before=BELT, after=BELT + " Note it."),))
    assert kept[0].field == step.field
    corrected = BELT.replace("4 to 6 mm", "4 to 5 mm")
    fixed = apply_edits((step,), (StepEdit(index=0, before=BELT, after=corrected),))
    assert fixed[0].field is not None and (fixed[0].field.min, fixed[0].field.max) == (4, 5)
    dropped = apply_edits((step,), (StepEdit(index=0, before=BELT, after="Measure the belt."),))
    assert dropped[0].field is None


def test_the_approver_can_say_a_range_is_not_a_measurement() -> None:
    from pdm.contracts import DocumentId, PlaybookStep
    from pdm.playbooks.domain import unmeasured

    step = PlaybookStep(
        text=BELT, source_doc=DocumentId("doc"), page=4, confidence=0.9, field=field_from_text(BELT)
    )
    assert unmeasured((step,), (1,))[0].field is None
    assert unmeasured((step,), ())[0].field == step.field
    with pytest.raises(ValueError, match="no step 2"):
        unmeasured((step,), (2,))
    with pytest.raises(ValueError, match="no measurement to remove"):
        unmeasured((step.model_copy(update={"field": None}),), (1,))
