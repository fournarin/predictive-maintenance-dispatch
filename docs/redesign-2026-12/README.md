# Third-generation screens: the brief

The owner commissioned this redesign on 2026-12-05 and handed the build to an
agent to run unattended for up to 17 hours. Everything the agent needs is in this
folder. **Start with [PLAN.md](PLAN.md) and follow it in order.**

| File | What it is | Read when |
|---|---|---|
| [PLAN.md](PLAN.md) | The work, in milestones, with acceptance criteria, safety rails and stop rules | First, completely |
| [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) | Tokens, type, layout, components, and the reason behind each choice | Before writing any CSS |
| [DATA-MAP.md](DATA-MAP.md) | Every element of every mockup, mapped to the API or table that backs it, or marked phase 2 | Before building each screen |
| [PHASE-2.md](PHASE-2.md) | Features that need backend work, specified so they can start the moment phase 1 is done | After phase 1 is merged |
| [REFERENCES.md](REFERENCES.md) | What was taken from MaintainX, Fiix, Vercel, Claude and ISA-101, and why | When a design choice is unclear |
| [PROGRESS.md](PROGRESS.md) | The running log the agent keeps: what is merged, what is next, what blocked | Updated at the end of every milestone |
| [assets/ATTRIBUTION.md](assets/ATTRIBUTION.md) | Licences of the photographs used in the demo | Before using any photo |

## The mockups

`mockups/` holds the owner-approved design as plain HTML that opens offline in
any browser (fonts and pictures are bundled), and `mockups/png/` the same pages
rendered at 1440 px (desk) and 390 px (phone).

| Screen | HTML | Picture | Route it replaces or adds |
|---|---|---|---|
| Shift lead's board, details tab | [board.html](mockups/board.html) | [png](mockups/png/board.png) | `/board` |
| Board, playbook tab | [board-playbook.html](mockups/board-playbook.html) | [png](mockups/png/board-playbook.png) | `/board` |
| Board, sidebar collapsed | [board-sidebar-collapsed.html](mockups/board-sidebar-collapsed.html) | [png](mockups/png/board-sidebar-collapsed.png) | every desk screen |
| Technician's job (phone) | [technician-job.html](mockups/technician-job.html) | [png](mockups/png/technician-job.png) | `/work/[ref]` |
| Operator's report (phone) | [report.html](mockups/report.html) | [png](mockups/png/report.png) | `/report` |
| Engineer's review | [review.html](mockups/review.html) | [png](mockups/png/review.png) | `/review/[proposalId]` |
| Engineer's playbook library | [review-library.html](mockups/review-library.html) | [png](mockups/png/review-library.png) | `/review` |
| Plant overview | [overview.html](mockups/overview.html) | [png](mockups/png/overview.png) | `/overview` |
| Machine detail | [machine.html](mockups/machine.html) | [png](mockups/png/machine.png) | new: `/machines/[id]` |
| Technicians | [technicians.html](mockups/technicians.html) | [png](mockups/png/technicians.png) | new: `/technicians` |
| Back office: rules | [settings-rules.html](mockups/settings-rules.html) | [png](mockups/png/settings-rules.png) | new: `/settings/rules` (phase 2) |
| Logo | [logo.html](mockups/logo.html) | [png](mockups/png/logo.png) | favicon, sidebar |
| Sign-in (added later, see [SIGN-IN.md](SIGN-IN.md)) | [sign-in.html](mockups/sign-in.html) | [desk](mockups/png/sign-in.png) · [phone](mockups/png/sign-in-phone.png) | `/sign-in` |

**The mockups are a direction, not a specification of data.** Their numbers,
names and timestamps are invented to show layout. The repository's rules
(`CLAUDE.md`, `docs/invariants.md`, `docs/design/REQUIREMENTS.md`) win wherever
a mockup disagrees with them; [PLAN.md](PLAN.md) lists the known conflicts and
how each is resolved.

The manual pages in the mockups are renders of the repository's own synthetic
manual, `fixtures/corpus/r-2000ic-maintenance.pdf` (ADR-033), and the highlight
positions come from that PDF's text layer.
