# ADR-151: The settings are shown read-only; editing waits for the owner

Written on 2026-12-07. Decided by the agent on the owner's delegation
(ADR-090), for step 1 only. Step 2 is a proposal and is **not decided**.
PHASE-2 item 4 of the 2026-12 redesign brief.

## Context

The owner wants the settings managed from screens. The project's rule is that
real data loads without code changes: plant, rules and policy are three YAML
files, every field read by something (`check_config_is_read`), and their
comments say where each value came from. Some of those values carry safety
weight: thresholds, `safety.measure_attempts`, the restore checks (ADR-136).
PHASE-2 item 4 splits the work. Step 1 shows the files. Step 2, editing, is
the owner's decision.

## Decision (step 1)

1. **`GET /settings`** (engineer and shift lead, logged as `read_settings`)
   returns:
   - the three files as they are on disk, comments included, each with its
     SHA-256 and whether it is the file the running API loaded at boot. The
     workers load the same files at their own boot, which the API cannot
     see, so the screen speaks for the API and says a change needs both
     restarted;
   - the loader run again on the files on disk, with its problems. A missing
     or unreadable file is reported, not a failed page;
   - the tables the loaded `Config` resolved: machines with station and line,
     shifts, skills, rules with threshold and severity, and two policy values
     a reader looks for first.
2. **`GET /settings/{name}`** returns one of the three files as an attachment.
   Any other name is a 404, so the path cannot reach another file.
3. **`/settings/plant`, `/settings/rules` and `/settings/policy`** show those
   tables, then the whole file in a monospace block with a "ดาวน์โหลดเป็น YAML"
   pill. Pills switch between the files (the owner asked for pill buttons).
   A report at the top says:
   - whether the files on disk validate;
   - whether they still match what is running. A changed file takes effect
     only on restart, because config is loaded once, at boot (invariants 7
     and 13).
4. **Nothing on these screens writes.** There is no form, and the API has no
   write route.

## Proposal (step 2, for the owner)

Two ways to edit from a screen. Both keep YAML as what the system boots from.

- **A. Edit, validate, hand over a new revision.**
  - The screen edits a copy of a file and runs the same loader on it.
  - It then offers the result as a download, or as a pull request, for an
    engineer to apply and restart.
  - The running system never writes its own config. A safety value changes
    only through a person who applies a reviewed file.
  - The comments are kept, because the edit is to the text.
  - Cost: a value takes effect only after someone applies it.
- **B. Store in the database, export YAML.**
  - Settings move to tables with history. The screen writes them, and YAML
    becomes an export.
  - Effect is immediate.
  - Cost: it reverses the "replace the files" loading path (CLAUDE.md) and
    the check that every field is read. The provenance comments would have to
    become a column.
  - A wrong threshold, typed on a screen, would be live at once.

**The agent recommends A.** It keeps the loading path the report describes,
and it keeps a person between a typed value and a safety decision
(principle 5). Values with no safety weight could use a lighter path later:
skill display names, station names, machine photos.

Nothing in step 2 is built until the owner answers.

## Consequences

- An engineer or shift lead can see what the system runs on. They can also
  see whether a file was changed without a restart, and download the file to
  change it.
- A technician and an operator are refused, as on the other desk pages.
- The settings remain the files. A screen shows them; it does not replace
  them.
