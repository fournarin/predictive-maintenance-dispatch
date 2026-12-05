# References: what was taken from where, and why

The owner reviewed every direction below on 2026-12-05 and asked for the
"MaintainX feel" in the end. This file says which part of each reference made
it into the design, so a later change can be checked against the reason
rather than against taste.

## MaintainX (web and mobile CMMS)

Taken:
- **List + detail split** for work orders: the shift lead keeps the queue in
  view while reading one job. Board mockup.
- **Four large status buttons** on a work order (open, on hold, in progress,
  done). The most recognisable MaintainX element; on a phone they are large
  touch targets. Board and technician mockups.
- **Work order cards** with an asset photo, ref, status and priority pills, due
  time and assignee avatar.
- **Filter chips** and a view switch (list / calendar / workload) in the page
  header.
- **Procedures as typed fields** (checkbox, number, pass/flag/fail): phase 2
  item 1. The technician mockup shows the target.
- **Workload view** as a person × time grid: overview mockup.

Not taken: colourful category tags, onboarding banners, chat. They add colour
without meaning (DESIGN-SYSTEM principle 1).

## Fiix

Taken: denser tables and a more neutral palette than MaintainX, which is
closer to how an engineer reads (library and settings tables).

## Vercel dashboard

Taken: the **sidebar content**: a workspace (plant) switcher at the top, a
search box with ⌘K, plain text navigation in small groups, counts on the
right, a neutral selected state, the user at the bottom.

## Claude (chat app)

Taken: the **sidebar behaviour**: one toggle that stays in the same place,
collapsing to a narrow rail with only the toggle, search, add and the avatar,
with a short width animation.

## ISA-101 (HMI design for process plants)

Taken: **colour only for abnormal or decision-relevant states** on a grey
base. A maintenance screen in a plant should behave like the plant's own HMIs:
if something is coloured, someone should look.

## Thai typography

Line height ≥ 1.5 for stacked vowels and tone marks; looped Thai for body text
read at a glance (docs/design/REQUIREMENTS.md, owner's decision after the
November trial); no letter-spacing on Thai.

## The owner's review notes from the design session (2026-12-05)

Recorded so the agent does not repeat rejected directions:

- First attempts looked "floating and scattered": no shared left edge, too many
  separate boxes, equal spacing everywhere. Fixed with one grid, fewer
  containers, rhythm in spacing.
- "Childish": large radii, pastel fills, bright blue primary everywhere. Fixed
  with 4–6 px radii, neutral greys, blue for one action per view, IBM Plex.
- Icon rails and icon fonts looked machine-made. Navigation is text.
- Drawn machine illustrations looked like a child's work: use real photos.
- Charts, workload and manual views looked like infographics until they had
  axes, units, sources, real page images and true highlight positions.
- The top bar held almost nothing: removed; the sidebar holds the mark, plant
  and user.
- Context for a repair was too thin: the board shows causes, history and the
  playbook; the technician gets typed steps (phase 2).
