# ADR-146: The engineer's review screen in the second-generation look

Written on 2026-12-05. Extends ADR-064 (what the review screen records), ADR-133
(one design system) and ADR-145 (a first visit reads without a guide). Decided
by the agent on the owner's delegation (ADR-090).

## Context

The second-generation screens (ADR-133 to ADR-144) covered the technician, the
shift lead and the operator. The engineer's screens were cut from that build
(`docs/design/TRACEABILITY.md`, section 3.5): they were designed (the render
`eng-review` in tag `archive/design-system-renders`) and kept working in the
first-generation look. The review screen is the one ADR-003 depends on: an
engineer approving a draft is the only way repair steps reach a technician.

## Decision

1. **`/review` and `/review/<id>` move to the second-generation frame**: the
   synthetic banner and the board's desk header (`board.css`), so the two desk
   screens share one header and cannot drift.
2. **The detail page keeps its reading order and its rules** (ADR-064): the
   draft on the left, the cited page on the right from 1100 px, one above the
   other on a phone; the evidence is not behind a tap; no clock.
3. **Each step says, before it is opened, whether its text is on its page.**
   Every cited page is fetched once and checked with the same exact match as
   the highlight (`locate`), so "พบในหน้า" never means "close enough"
   (REQ-E-02). A step citing another document keeps "คนละเอกสาร" (ADR-015).
4. **What needs a second look is listed above the steps, step by step**, never
   as a count (REQ-G-12): another document, a page from another model, a
   withdrawn manual, text not found. When nothing is flagged it says that the
   system checked only that the text is on the page, not that the step is right.
5. **"ร่าง ยังไม่อนุมัติ" is a word label on the draft** (REQ-E-07), and a
   decided draft says so in words.
6. **ADR-145's rules apply**: a first-visit guide on the queue and on the
   detail page, headings on every block, and a legend behind one tap for the
   marks (found, not found, another document, highlight).
7. **The approve, send-back and dismiss forms are unchanged** (`decisions.tsx`):
   the same fields and server actions, restyled. What the review screen records
   (ADR-064) does not change.

## Not done

From the render: per-step "evidence seen" ticks that gate approval (REQ-E-06),
number-and-unit mismatch highlighting (REQ-E-03), the count of open orders an
approval reaches (REQ-E-13). Each needs a backend field or rule this change does
not add. The gaps, loops and notes screens keep the first-generation look.
