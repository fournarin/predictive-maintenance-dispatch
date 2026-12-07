"""A measured step's range is a safety-relevant constant with a source (ADR-148)."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from pdm.contracts import DocumentId, FieldKind, PlaybookStep, StepField

TEXT = "Deflection must be 4 to 6 mm under 20 N of applied force."
RANGE = StepField(kind=FieldKind.NUMBER, unit="mm", min=4, max=6, source_text="4 to 6 mm")


def step(**field: object) -> PlaybookStep:
    return PlaybookStep(
        text=TEXT,
        source_doc=DocumentId("doc"),
        page=4,
        confidence=0.9,
        **field,  # type: ignore[arg-type]
    )


def test_the_range_judges_a_value() -> None:
    assert RANGE.out_of_spec(7.5) and RANGE.out_of_spec(3.9)
    assert not RANGE.out_of_spec(4.0) and not RANGE.out_of_spec(6.0)


def test_a_one_sided_range_checks_only_its_side() -> None:
    upper = StepField(kind=FieldKind.NUMBER, unit="°C", max=70, source_text="below 70 °C")
    assert upper.out_of_spec(71) and not upper.out_of_spec(-10)
    lower = StepField(kind=FieldKind.NUMBER, unit="bar", min=5, source_text="at least 5 bar")
    assert lower.out_of_spec(4.9) and not lower.out_of_spec(500)


@pytest.mark.parametrize(
    "broken",
    [
        dict(kind=FieldKind.NUMBER, unit="mm", min=4, max=6),  # no source
        dict(kind=FieldKind.NUMBER, min=4, max=6, source_text="4 to 6 mm"),  # no unit
        dict(kind=FieldKind.NUMBER, unit="mm", source_text="4 to 6 mm"),  # no limit
        dict(kind=FieldKind.NUMBER, unit="mm", min=6, max=4, source_text="4 to 6 mm"),
        dict(kind=FieldKind.PASS_FAIL, unit="mm"),  # pass/fail has no unit
        # The quoted words carry every figure and the unit, not just appear somewhere.
        dict(kind=FieldKind.NUMBER, unit="mm", min=40, max=60, source_text="4 to 6 mm"),
        dict(kind=FieldKind.NUMBER, unit="Nm", min=4, max=6, source_text="4 to 6 mm"),
    ],
)
def test_a_field_without_its_range_or_source_is_refused(broken: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        StepField(**broken)  # type: ignore[arg-type]


def test_the_quoted_range_must_be_in_the_cited_words() -> None:
    assert step(field=RANGE).field == RANGE
    with pytest.raises(ValidationError, match="not in the step's cited words"):
        PlaybookStep(
            text="Deflection must be 4 to 8 mm.",
            source_doc=DocumentId("doc"),
            page=4,
            confidence=0.9,
            field=RANGE,
        )


def test_a_step_without_a_field_is_todays_checkbox() -> None:
    assert step().field is None
