"""The approver sets what a step records, from words quoted out of it (ADR-150)."""

from __future__ import annotations

import pytest

from pdm.contracts import DocumentId, FieldKind, PlaybookStep
from pdm.playbooks.domain import RangeEdit, step_changes, with_ranges
from pdm.playbooks.fields import field_from_quote, field_from_text

TEXT = "Check the belt. Deflection 4 to 6 mm is normal for this drive."


def step(text: str = TEXT) -> PlaybookStep:
    return PlaybookStep(text=text, source_doc=DocumentId("doc"), page=4, confidence=0.9)


def test_the_reader_offers_nothing_here_and_the_approver_can_set_it() -> None:
    assert field_from_text(TEXT) is None  # no "measure" or "must be": not offered
    field = field_from_quote(TEXT, FieldKind.NUMBER, "4 to 6 mm")
    assert field is not None and (field.min, field.max, field.unit) == (4, 6, "mm")
    assert field.source_text == "4 to 6 mm"


@pytest.mark.parametrize(
    ("words", "why"),
    [
        ("4 to 5 mm", "ไม่อยู่ในข้อความ"),  # typed, not quoted
        ("Check the belt.", "หนึ่งช่วงพอดี"),  # quoted, but no range
        ("", "ไม่อยู่ในข้อความ"),
    ],
)
def test_a_range_is_only_ever_read_from_the_quoted_words(words: str, why: str) -> None:
    with pytest.raises(ValueError, match=why):
        field_from_quote(TEXT, FieldKind.NUMBER, words)


def test_pass_fail_and_checkbox_need_no_words() -> None:
    assert field_from_quote(TEXT, FieldKind.PASS_FAIL, None) is not None
    assert field_from_quote(TEXT, FieldKind.CHECKBOX, "anything") is None


def test_the_changes_are_recorded_before_and_after() -> None:
    drafted = (step(), step("Refit the guard."))
    approved = with_ranges(drafted, (RangeEdit(step=1, kind=FieldKind.NUMBER, words="4 to 6 mm"),))
    changes = step_changes(drafted, approved)
    assert [(one.index, one.what, one.before) for one in changes] == [(0, "field", None)]
    assert changes[0].after is not None and changes[0].after["source_text"] == "4 to 6 mm"
    assert step_changes(drafted, drafted) == ()
    with pytest.raises(ValueError, match="no step 3"):
        with_ranges(drafted, (RangeEdit(step=3, kind=FieldKind.CHECKBOX),))


@pytest.mark.parametrize(
    ("text", "words"),
    [
        ("Gap must be 14 to 16 mm.", "4 to 16 mm"),  # a figure cut short
        ("Torque 4 to 6 Nm.", "4 to 6 N"),  # a unit cut short
        ("Set 1.5 to 6 mm.", "5 to 6 mm"),  # a decimal cut short
    ],
)
def test_a_quote_cut_out_of_a_figure_is_refused(text: str, words: str) -> None:
    """The range is read over the whole step, so a part of a figure is not a range (review)."""
    with pytest.raises(ValueError):
        field_from_quote(text, FieldKind.NUMBER, words)


def test_a_reworded_step_becomes_conditional_on_a_range_set_in_the_same_approval() -> None:
    from pdm.playbooks.domain import StepEdit, apply_edits, reread_conditions

    words = "If deflection is outside that range, adjust the tension."
    drafted = (step(), step("Adjust the tension."))
    reworded = apply_edits(drafted, (StepEdit(index=1, before="Adjust the tension.", after=words),))
    assert reworded[1].when is None  # step 1 records nothing yet
    ranged = with_ranges(reworded, (RangeEdit(step=1, kind=FieldKind.NUMBER, words="4 to 6 mm"),))
    final = reread_conditions(ranged, {1})
    assert final[1].when is not None and final[1].when.step == 1
    # A step the approver did not reword is never given a condition they did not see.
    assert reread_conditions(ranged, set())[1].when is None
    assert [one.what for one in step_changes(drafted, final)] == ["field", "condition"]


def test_set_twice_is_refused() -> None:
    edit = RangeEdit(step=1, kind=FieldKind.PASS_FAIL)
    with pytest.raises(ValueError, match="set twice"):
        with_ranges((step(),), (edit, edit))


def test_a_condition_reads_the_kind_its_words_name() -> None:
    from pdm.contracts import StepCondition, StepField, StepOutcome, condition_problems

    words = "If deflection is outside that range, adjust the tension."
    rule = StepCondition(step=1, when=StepOutcome.OUT_OF_SPEC, source_text=words[:35])
    check = step().model_copy(update={"field": StepField(kind=FieldKind.PASS_FAIL)})
    assert (
        "read a number value"
        in condition_problems((check, step(words).model_copy(update={"when": rule})))[0]
    )


def test_off_page_confirmations_are_recorded_with_the_words() -> None:
    from pdm.playbooks.domain import off_page_changes

    changes = off_page_changes((step(), step("Refit.")), (2,))
    assert [(one.index, one.what, one.after) for one in changes] == [
        (1, "off_page", {"text": "Refit.", "page": 4})
    ]
    with pytest.raises(ValueError):
        off_page_changes((step(),), (2,))
