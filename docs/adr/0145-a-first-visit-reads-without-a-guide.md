# ADR-145: A first visit reads without anybody explaining it

Written on 2026-12-05. Extends ADR-139 (detail behind a tap), ADR-140 (a board
that asks first) and ADR-141 (what a proposal carries). Decided by the agent on
the owner's delegation (ADR-090), on the owner's finding of the same day.

## Context

The second-generation screens cut words for the person who uses them every
shift. The owner then looked at them as a first-time visitor and could not tell
what most things meant:

- the shift lead's line strip shows station numbers 1-4, some amber, and nothing
  says what a number or the amber is;
- the priority marks (circle, outlined diamond, filled diamond, square) have no
  legend anywhere;
- "ระบบเสนอ สมชาย" does not say proposed for what, or why that person, although
  every proposal already carries the reason (`assigned_because`, ADR-141);
- one button, "ให้คนอื่น · พักไว้", holds two different answers;
- the row of tabs under the queue ("ระบบกันไว้ก่อน 0" and four more) names
  piles without saying what is in them;
- "ยืนยันให้ สมชาย" wraps between the verb and the name on a narrow screen.

A reviewer, a new shift lead or a technician covering from another line meets
these screens cold. ADR-014's trial will too.

## Decision

Progressive disclosure: the daily view stays as compact as it is, and the
meaning is one tap or one line away.

1. **Every block has a short heading** that says what it holds, in Thai
   ("สายการผลิต", "รอคุณตัดสินใจ", "อื่น ๆ ในกะนี้").
2. **One legend, behind a tap**, on the board and on the technician's job page:
   what a lit station number means (amber solid: over the threshold now; amber
   outline: forecast to cross it), and the four priority marks with their words.
   It uses the marks and colours already on the screen and no new ones.
3. **Each proposal says why this person in one line**: "ระบบเสนอให้ <name> ทำ"
   followed by the backend's `assigned_because`, cut to one line, with the
   full sentence in the drawer as before. The screen composes no reason of its
   own (ADR-005, ADR-063).
4. **Two answers, two buttons**: "ให้คนอื่น" opens the list of other people;
   "พักไว้" opens the reason form. Confirming stays the one primary button.
5. **The tabs under the queue each carry a one-line hint** saying what the pile
   is, under a heading. The labels the screen checks read are kept.
6. **A first-visit guide** on the board, the technician's job page and the
   report screen: three numbered lines on what the screen is for, what matters
   most and what to press first, with one button to dismiss it. Dismissal is
   remembered per screen in the browser (`localStorage`); nothing is stored on
   the server, and a phone shared between people shows it once.
7. **Names never break from the verb**: a button's label does not wrap inside
   "ยืนยันให้ <name>".

No gradients, no emoji, no shadows and no colour beyond the existing tokens.

## How it is checked

Fresh screenshots of each screen go to a reviewer agent that has seen neither
the code nor the documents. It is asked in Thai what the screen is for, which
item matters most and what it would press first. The pass ends when it answers
correctly for every screen; its answers are recorded in the pull request.

## What would reverse this

If a trial shows daily users reading past the hints or dismissing the guide as
noise, the hints go behind the legend's tap as well.
