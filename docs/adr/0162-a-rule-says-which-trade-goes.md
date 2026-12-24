# ADR-162: A rule says which trade goes, and nobody is suggested where nothing does

Written on 2026-12-24. Adds to ADR-041, ADR-132 and ADR-158. Decided on the
owner's delegation (ADR-090).

## Context

A job's trade came from its approved playbook and from nowhere else. Two kinds of
job have none: a signal whose steps nobody has approved yet, and a fault somebody
typed. For both the round put forward whoever was free first, and the control
room set that name on its one black button. A shift lead reading the page found a
mechanic offered for a door switch, and an electrician for an oil leak, with an
electrician and a mechanic on shift. The page did say the trade was not given. It
said it in the same breath as the missing steps, and it read as paperwork.

ADR-041 left the trade empty because a guess is worse than a visible absence. A
name on a button hid the absence again.

## Decision

1. **A detection rule may name a `skill`.** It is the plant's own answer to "who
   goes when this goes off", written beside the threshold by the person who
   writes the threshold. The order takes it when no approved playbook exists. A
   playbook's trade wins as soon as there is one.
2. **Checked at boot.** The trade has to be one the plant declares, and one
   symptom goes to one trade, because an order carries the symptom.
3. **Where nothing names a trade, the control room names nobody.** It says the
   system does not know which trade, lists the shift with each person's trades and
   when they are free, free first, and the lead picks. Nothing is picked for them.
4. **The round still counts such a job** and still holds a place for it in the
   crew's plan. That is a statement about hours, not about who is right for it.

## Rejected

- **Reading the trade out of the typed words.** "Oil at the joint" is easy and
  "it jerks" is not, and a wrong reading would look exactly like a right one.
- **Asking the operator.** They know what they saw. Asking which trade it needs
  adds a question to the page that has to be the fastest one in the plant.
- **Refusing to send until an engineer names it.** The lead knows their crew, and
  at two in the morning there may be no engineer.

## Consequences

`config/rules.yaml` names no trades, so nothing the evaluation measures has
changed. The demo plant sends its door switch to an electrician. A plant that
fills the field in gets the right person proposed before any manual has been
through review.

## Tests

`tests/platform/test_config.py`: the trade is read, an undeclared one stops the
boot, and so do two answers for one symptom. `tests/work/test_issuing_work_orders.py`:
the order carries it, and a symptom the plant says nothing of stays empty.
`web/e2e/overview.spec.ts`: a job with no trade has no name on its button.
