# ADR-154: A settings file is edited as a checked copy, and a person applies it

Written on 2026-12-22. Decides step 2 of ADR-151, which proposed two ways to
edit the settings from a screen and left the choice to the owner. On
2026-12-22 the owner handed the choice back to the agent; the agent took
option A, which it had recommended. PHASE-2 item 4 of the 2026-12 redesign
brief.

## Context

The settings are three YAML files. The system loads them once, at boot, and
their comments say where each value came from. Some values carry safety
weight: rule thresholds, how long a reading must stay over the line, whether a
rule is safety-critical, the policy's `safety` block. ADR-151 step 1 shows the
files and validates them; nothing writes.

## Decision

1. **The screen edits a copy of one file as text.** `/settings/{section}/edit`
   holds the whole file, comments included, so the provenance stays beside
   the value it explains.
2. **`POST /settings/{name}/check`** (engineer and shift lead, logged as
   `check_settings_draft`) copies the other two files from the config
   directory into a temporary directory, writes the draft beside them, and runs
   `load_config` there, the same loader the system boots with. Cross-file
   checks (a rule on a machine model the plant does not have) therefore apply
   to a draft. It answers with:
   - the loader's problems, one each;
   - a unified diff against the file on disk;
   - every value that changed, by path (`rules[R-motor-temp-high].threshold`),
     with before and after. A list of mappings is keyed by its id, so moving a
     rule within the file is not reported as every rule changing. A rule's
     trigger fields and anything under `safety` are marked as safety changes;
   - whether the file on disk is still the one the draft began from. If
     someone changed it in the meantime, applying the draft would undo their
     edit, and the screen says so.
   The temporary directory is removed before the answer is sent.
3. **`POST /settings/{name}/revision`** (logged as
   `download_settings_revision`) checks the draft again and returns it as an
   attachment only if it loads. An invalid file is refused with 422, so a
   file that would stop the system from booting never leaves the screen with
   the name `plant.yaml`.
4. **Nothing writes to the config directory.** An engineer puts the downloaded
   file in place and restarts the API and the workers, as for any change to
   the files (invariants 7 and 13). The screen says this beside the button.
5. **A draft is at most 256 KB.** The real files are a few kilobytes.

## Rejected

- **B, settings in the database with YAML as an export** (ADR-151). Immediate,
  and that is the problem: a mistyped threshold would be live at once, the
  "replace the files" loading path would stop being the truth, and the
  provenance comments would have to become a column.
- **Writing the file in place and asking for a restart.** It is one click
  from B: the person who typed the value would also be the one who applied
  it, with no review in between.
- **Opening a pull request from the screen.** It needs the plant's server to
  hold a token for the repository, which is a credential the deployment does
  not otherwise have. A download works offline and leaves the review to
  whatever process the plant already uses.
- **A form per field instead of the text.** It would need a form for every
  shape in three schemas, and it would drop the comments.

## Consequences

- An engineer or shift lead can propose a change without a text editor on the
  server, and sees exactly which values it touches before anyone applies it.
- The shift lead can draft and download; applying still needs file access,
  which a shift lead does not have.
- A value with no safety weight (a station name) goes through the same path.
  A lighter path for those stays open, as ADR-151 noted.
