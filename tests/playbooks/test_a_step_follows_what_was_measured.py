"""Which step comes next, on what was measured (ADR-149, PHASE-2 item 2)."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from pdm.contracts import (
    DocumentId,
    FieldKind,
    IsolationPoint,
    PlaybookStep,
    StepCondition,
    StepKind,
    StepOutcome,
    condition_problems,
)
from pdm.playbooks.fields import condition_from_text, field_from_text
from pdm.playbooks.route import Found, Next, Then, after, applies, skipped

MEASURE = "Measure belt deflection. Deflection must be 4 to 6 mm under 20 N."
IF_OUT = "If deflection is outside that range, slacken the motor mount bolts and reset tension."
AGAIN = "If deflection is still outside the range, re-tension and measure it again."


def step(text: str, **more: object) -> PlaybookStep:
    return PlaybookStep(
        text=text,
        source_doc=DocumentId("doc"),
        page=4,
        confidence=0.9,
        **more,  # type: ignore[arg-type]
    )


def belt(*, loop: bool = False) -> tuple[PlaybookStep, ...]:
    """1 prepare, 2 measure, 3 correct if out of range, 4 refit."""
    field = field_from_text(MEASURE)
    words = AGAIN if loop else IF_OUT
    return (
        step("Remove the belt guard."),
        step(MEASURE, field=field),
        step(words, when=condition_from_text(words, [None, field])),
        step("Refit the guard."),
    )


OUT = {2: Found(out_of_spec=True, times=1)}
IN = {2: Found(out_of_spec=False, times=1)}


def test_the_manual_words_become_a_condition_on_the_step_before() -> None:
    steps = belt()
    rule = steps[2].when
    assert rule is not None
    assert (rule.step, rule.when, rule.source_text) == (
        2,
        StepOutcome.OUT_OF_SPEC,
        "If deflection is outside that range",
    )
    assert not rule.measure_again


def test_in_spec_skips_the_correction_and_out_of_spec_does_it() -> None:
    steps = belt()
    assert after(steps, 2, IN, attempts=3) == Next(Then.STEP, 4)
    assert after(steps, 2, OUT, attempts=3) == Next(Then.STEP, 3)
    assert skipped(steps, IN) == {3} and skipped(steps, OUT) == frozenset()


def test_a_condition_not_yet_decidable_is_done_not_skipped() -> None:
    steps = belt()
    assert applies(steps, 3, {}) is None
    assert after(steps, 1, {}, attempts=3) == Next(Then.STEP, 2)
    assert 3 not in skipped(steps, {})


def test_the_last_step_leads_to_closing_and_so_does_a_skipped_tail() -> None:
    steps = belt()
    assert after(steps, 4, IN, attempts=3) == Next(Then.CLOSE)
    tail = steps[:3]
    assert after(tail, 2, IN, attempts=3) == Next(Then.CLOSE)


def test_measuring_again_loops_back_until_in_spec() -> None:
    steps = belt(loop=True)
    rule = steps[2].when
    assert rule is not None and rule.measure_again and rule.again_text == "measure it again"
    assert after(steps, 3, OUT, attempts=3) == Next(Then.STEP, 2)
    # Re-measured in spec: the correction is now skipped and the loop is over.
    assert after(steps, 2, {2: Found(False, 2)}, attempts=3) == Next(Then.STEP, 4)


def test_the_loop_ends_at_an_engineer_after_the_allowed_recordings() -> None:
    """A walk that keeps measuring out of spec cannot go round for ever."""
    steps = belt(loop=True)
    at, times, visited = 2, 0, []
    for _ in range(50):
        if at == 2:
            times += 1
        nxt = after(steps, at, {2: Found(True, times)}, attempts=3)
        visited.append(at)
        if nxt.then is not Then.STEP:
            break
        assert nxt.step is not None
        at = nxt.step
    # The engineer stop keeps the way on: step 4 may be the one that takes the locks off.
    assert nxt == Next(Then.ENGINEER, 4, measured=2)
    assert times == 3 and visited == [2, 3, 2, 3, 2, 3]


def test_out_of_range_arguments_are_refused() -> None:
    with pytest.raises(ValueError):
        after(belt(), 9, {}, attempts=3)
    with pytest.raises(ValueError):
        after(belt(), 1, {}, attempts=0)


@pytest.mark.parametrize(
    ("text", "outcome"),
    [
        ("If the reading is within the stated range, refit the guard.", StepOutcome.IN_SPEC),
        ("If the gap is not within the tolerance, shim the mount.", StepOutcome.OUT_OF_SPEC),
    ],
)
def test_other_wordings_of_a_condition(text: str, outcome: StepOutcome) -> None:
    rule = condition_from_text(text, [field_from_text(MEASURE)])
    assert rule is not None and rule.when is outcome and rule.source_text in text


@pytest.mark.parametrize(
    "text",
    [
        "Refit the guard.",
        # A condition on something the procedure never measured.
        "If the belt is cracked, replace it.",
        # Not at the start: the step is not conditional, only mentions a range.
        "Slacken the bolts if the deflection is outside that range.",
        # A second condition this cannot see: a cracked belt must not be skipped (review).
        "If deflection is outside that range or the belt is cracked, replace the belt.",
        # Not a measurement: a range of reach.
        "If the operator is within the range of the robot, stop it.",
        "If the guard is outside the range of the robot arm, move it.",
        # "fails to light" is not the result of a check, and a range step is not pass/fail.
        "If the lamp fails to light, replace it.",
        "If the check fails, replace the bearing.",
    ],
)
def test_anything_else_is_unconditional(text: str) -> None:
    assert condition_from_text(text, [field_from_text(MEASURE)]) is None


def test_pass_and_fail_read_the_nearest_pass_fail_step() -> None:
    from pdm.contracts import StepField

    check = StepField(kind=FieldKind.PASS_FAIL)
    rule = condition_from_text(
        "If the check fails, replace the bearing.", [check, field_from_text(MEASURE)]
    )
    assert rule is not None and (rule.step, rule.when) == (1, StepOutcome.OUT_OF_SPEC)


@pytest.mark.parametrize(
    "text",
    [
        "If deflection is outside that range, slacken the bolts; you cannot measure it again.",
        "If deflection is outside that range, slacken the bolts. Check again the guard is fitted.",
    ],
)
def test_measure_again_only_when_the_words_say_so(text: str) -> None:
    rule = condition_from_text(text, [None, field_from_text(MEASURE)])
    assert rule is not None and not rule.measure_again


def test_rewording_reads_the_condition_again() -> None:
    from pdm.playbooks.domain import StepEdit, apply_edits

    steps = belt()
    plain = "Slacken the motor mount bolts and reset tension."
    dropped = apply_edits(steps, (StepEdit(index=2, before=IF_OUT, after=plain),))
    assert dropped[2].when is None
    kept = apply_edits(steps, (StepEdit(index=2, before=IF_OUT, after=IF_OUT + " Note it."),))
    assert kept[2].when == steps[2].when


def test_no_measured_step_before_means_no_condition() -> None:
    assert condition_from_text(IF_OUT, [None, None]) is None


def test_the_condition_must_quote_the_steps_own_words() -> None:
    rule = StepCondition(step=1, when=StepOutcome.OUT_OF_SPEC, source_text="If it is outside")
    with pytest.raises(ValidationError, match="not in the step's cited words"):
        step("Slacken the bolts.", when=rule)


def test_measuring_again_needs_its_words() -> None:
    with pytest.raises(ValidationError, match="measuring again"):
        StepCondition(step=1, when=StepOutcome.OUT_OF_SPEC, source_text="x", measure_again=True)


def test_conditions_taken_together() -> None:
    field = field_from_text(MEASURE)
    on_itself = StepCondition(step=1, when=StepOutcome.OUT_OF_SPEC, source_text=IF_OUT[:35])
    assert condition_problems((step(IF_OUT, field=None, when=on_itself),)) == [
        "step 1: a condition reads an earlier step, not step 1"
    ]
    unmeasured = (step("Look at the belt."), step(IF_OUT, when=on_itself))
    assert "records no value" in condition_problems(unmeasured)[0]
    point = IsolationPoint(point_id="E1", label="main switch", energy="electrical")
    energy = (
        step(MEASURE, field=field),
        step(IF_OUT, when=on_itself, kind=StepKind.ISOLATION, isolation_points=(point,)),
    )
    assert "never skipped" in condition_problems(energy)[0]
    waiting = (step(MEASURE, field=field), step(IF_OUT, when=on_itself, wait_minutes=30))
    assert "a step with a wait is never skipped" in condition_problems(waiting)[0]
    on_conditional = (
        step(MEASURE, field=field),
        step(
            IF_OUT + " Measure the gap. It must be 1 to 2 mm.",
            when=on_itself,
            field=field_from_text("Measure the gap. It must be 1 to 2 mm."),
        ),
    )
    second = StepCondition(step=2, when=StepOutcome.OUT_OF_SPEC, source_text=IF_OUT[:35])
    assert "is itself conditional" in " ".join(
        condition_problems((*on_conditional, step(IF_OUT, when=second)))
    )
    in_spec_loop = StepCondition(
        step=1,
        when=StepOutcome.IN_SPEC,
        source_text=AGAIN[:44],
        measure_again=True,
        again_text="measure it again",
    )
    assert (
        "only for a value out of spec"
        in condition_problems((step(MEASURE, field=field), step(AGAIN, when=in_spec_loop)))[0]
    )
    assert field is not None and field.kind is FieldKind.NUMBER
