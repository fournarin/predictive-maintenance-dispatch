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

from pdm.contracts import FieldKind, StepField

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
