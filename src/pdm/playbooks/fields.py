"""The field a drafted step records, read from the step's own words (ADR-148).

Deterministic and at build time: the drafter's step text is the manual's own
words, the span the page citation proves, so a range found in it is a range
the page states. A range is a tolerance - "must be 4 to 6 mm" - and only a
step that asks for a measurement gets one; a single figure ("torqued to
10 Nm") is a setting to apply, not a value to record, and stays a checkbox.

Anything this reads, a person approves (ADR-003): the review screen shows the
field and the quoted words beside the step, and nothing here is final.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

from pdm.contracts import FieldKind, StepCondition, StepField, StepOutcome

# Units a maintenance manual states a tolerance in. A unit this list does not
# know leaves the step a checkbox: a field with the wrong unit is worse than
# none (principle 5).
_UNITS = (
    "mm",
    "µm",
    "um",
    "Nm",
    "N·m",
    "N",
    "kN",
    "bar",
    "kPa",
    "MPa",
    "V",
    "A",
    "mA",
    "Ω",
    "ohm",
    "°C",
    "degrees Celsius",
    "rpm",
    "Hz",
    "s",
)
_NUMBER = r"\d+(?:\.\d+)?"
# The low figure starts a number: not the "2" of "1,2" (a comma decimal this
# does not read), of "F2-10" (a part label) or of "-5" (a sign it would drop).
_RANGE = re.compile(
    rf"(?P<between>\bbetween\s+)?(?<![\w.,\-−+])(?P<low>{_NUMBER})\s*"
    rf"(?P<sep>to|-|–|—|and)\s*(?P<high>{_NUMBER})\s*"
    rf"(?P<unit>{'|'.join(re.escape(unit) for unit in sorted(_UNITS, key=len, reverse=True))})"
    r"(?![\w·])"
)
# "1 to 4 to 25 Nm" is a sequence of settings, not a tolerance.
_CHAINED = re.compile(rf"{_NUMBER}\s*(?:to|-|–|—)\s*$")
# The words that make a range something to record rather than background.
_MEASURE = re.compile(r"\b(measure|must be|check that|verify that|should read|within)\b", re.I)


def field_from_text(text: str) -> StepField | None:
    """A number field when the step asks for one measurement against one range.

    Two ranges in one step is two measurements in one step: which one the
    technician enters is a question for the approver, not for a pattern, so the
    step stays a checkbox and the review screen shows it unmarked.
    """
    if not _MEASURE.search(text):
        return None
    found = [
        match
        for match in _RANGE.finditer(text)
        # "and" joins a range only after "between": "6 and 8 mm" alone is two figures.
        if (match["sep"] != "and" or match["between"])
        and not _CHAINED.search(text[: match.start()])
    ]
    if len(found) != 1:
        return None
    match = found[0]
    low, high = float(match["low"]), float(match["high"])
    if low > high:
        return None
    return StepField(
        kind=FieldKind.NUMBER,
        unit=match["unit"],
        min=low,
        max=high,
        source_text=text[match.start("low") : match.end()],
    )


# "If deflection is outside that range, ..." - a step the manual makes depend
# on the measurement before it. Only these words are read, and only when the
# condition ends where the clause does: "outside that range or the belt is
# cracked" is a second condition this cannot see, and "within the range of the
# robot" is not a measurement at all (ADR-149). A condition the page does not
# state in a step's own words is not drafted.
_IF_RANGE = re.compile(
    r"^If\s+(?:the\s+)?[\w\s-]{1,40}?\s+(?:is|are|reads)\s+(?:still\s+)?"
    r"(?P<side>outside|out\s+of|not\s+within|within|inside)\s+"
    r"(?:that|the|this|the\s+stated|the\s+specified)\s+(?:range|tolerance|limits?)"
    r"(?=\s*[,;])",
    re.I,
)
# "If the check fails, ..." / "If it passes, ..." - only on a pass/fail step.
_IF_RESULT = re.compile(
    r"^If\s+(?:the\s+)?[\w\s-]{1,40}?\s+(?P<side>fails|passes)(?=\s*[,;])",
    re.I,
)
# Words that send the technician back to measure again after this step, and
# not when the sentence says it cannot be done.
_AGAIN = re.compile(r"\b(?:re-?measure|measure\s+(?:it|the\s+\w+)\s+again)\b(?!\s+is\s+not)", re.I)
_NEGATED = re.compile(r"\b(?:not|never|cannot|can't|do\s+not|don't)\s+$", re.I)


def condition_from_text(text: str, earlier: Sequence[StepField | None]) -> StepCondition | None:
    """When the step's own words make it depend on the last measured step before it.

    `earlier` is the fields of the steps before this one, in order. Range words
    read the nearest number step, "fails"/"passes" the nearest pass/fail step;
    with none there is nothing for the words to refer to, and the step stays
    unconditional - shown to the approver as it is, not guessed at.
    """
    by_range = _IF_RANGE.match(text)
    match = by_range or _IF_RESULT.match(text)
    if match is None:
        return None
    wanted = FieldKind.NUMBER if by_range else FieldKind.PASS_FAIL
    measured = [
        number
        for number, field in enumerate(earlier, start=1)
        if field is not None and field.kind is wanted
    ]
    if not measured:
        return None
    side = re.sub(r"\s+", " ", match["side"].lower())
    out = side in ("outside", "out of", "not within", "fails")
    rest = text[match.end() :]
    again = _AGAIN.search(rest) if out else None
    if again is not None and _NEGATED.search(rest[: again.start()]):
        again = None
    return StepCondition(
        step=measured[-1],
        when=StepOutcome.OUT_OF_SPEC if out else StepOutcome.IN_SPEC,
        source_text=match.group(0),
        measure_again=again is not None,
        again_text=again.group(0) if again else None,
    )


def field_from_quote(text: str, kind: FieldKind, words: str | None) -> StepField | None:
    """The field an approver sets on a step, from words they quote out of it (ADR-150).

    The approver decides *that* a step is a measurement - the reading above
    only offers one when the step asks for it - but not *what* the range is:
    that is still read from the manual's own words, which must be in the step
    and must state exactly one range with a unit. A checkbox has no field.
    """
    if kind is FieldKind.CHECKBOX:
        return None
    if kind is FieldKind.PASS_FAIL:
        return StepField(kind=FieldKind.PASS_FAIL)
    quoted = (words or "").strip()
    if not quoted or quoted not in text:
        raise ValueError(f"คำที่ยกมา “{quoted}” ไม่อยู่ในข้อความของขั้นนี้ ต้องยกคำจากขั้นนั้นตรงตัว")
    # Read over the whole step, not the quote alone: "4 to 16 mm" quoted out of
    # "14 to 16 mm" must not become a range the manual never stated, so only a
    # range the step itself states, lying inside the quoted words, is taken.
    start = text.index(quoted)
    end = start + len(quoted)
    found = [
        match
        for match in _RANGE.finditer(text)
        if (match["sep"] != "and" or match["between"])
        and not _CHAINED.search(text[: match.start()])
        and start <= match.start("low")
        and match.end() <= end
    ]
    if len(found) != 1:
        raise ValueError(f"ในคำ “{quoted}” ต้องมีช่วงค่าพร้อมหน่วยหนึ่งช่วงพอดี เช่น “4 to 6 mm”")
    match = found[0]
    low, high = float(match["low"]), float(match["high"])
    if low > high:
        raise ValueError(f"ช่วง “{match.group(0)}” ค่าต่ำสุดมากกว่าค่าสูงสุด")
    return StepField(
        kind=FieldKind.NUMBER,
        unit=match["unit"],
        min=low,
        max=high,
        source_text=text[match.start("low") : match.end()],
    )
