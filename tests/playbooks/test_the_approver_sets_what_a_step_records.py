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
