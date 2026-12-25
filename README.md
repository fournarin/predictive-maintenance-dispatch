# Predictive maintenance with automatic work-order dispatch

[![ci](https://github.com/fournarin/predictive-maintenance-dispatch/actions/workflows/ci.yml/badge.svg)](https://github.com/fournarin/predictive-maintenance-dispatch/actions/workflows/ci.yml) ![Python](https://img.shields.io/badge/Python-FastAPI-3776AB) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-plain%20SQL-336791) ![OR-Tools](https://img.shields.io/badge/OR--Tools-CP--SAT-4285F4) ![Next.js](https://img.shields.io/badge/Next.js-web-000000)

**Turns machine signals into repair tickets a technician can work from: cited
steps from the manual, ranked against what the shift can handle, released by a
person.**

Individual Study project at Chulalongkorn University, one student, one term, for
a vehicle assembly plant moving towards full automation. **It has not run on
plant data** - every screen and figure here uses generated signals and synthetic
or manufacturer manuals ([limitations](#limitations)).

<p align="center">
  <a href="#the-problem">Problem</a> · <a href="#what-it-does">What it does</a> · <a href="#results">Results</a> · <a href="#screens">Screens</a> · <a href="#architecture">Architecture</a> · <a href="#quick-start">Quick start</a> · <a href="#how-this-was-built">How this was built</a>
</p>

<p align="center">
<img src="docs/images/demo.gif" width="720" alt="The core flow in nine captioned frames: an operator reports a fault, the shift lead confirms the technician the dispatch round proposed, and that technician's phone shows the job under way with the confirmed one queued next, a repair step citing its manual page, and the cited page">
</p>

<p align="center"><sub>The core flow, recorded from the running system on seeded synthetic data (API, worker and web app on PostgreSQL, without Docker). The screens are in Thai, for the plant's technicians; captions are added.</sub></p>

## The problem

The advisor's brief: *monitor and predict maintenance, say where a technician
should repair and how, issue tickets automatically, and rank them against the
technicians' load - important work first when the shift is busy, lower-priority
work released when it is quiet.*

Two things make this harder than it sounds. A repair instruction that is
plausible but wrong is worse than none, so an AI cannot simply write the steps.
And the plant's sensor data never arrived this term, so the system had to be
usable without it - and able to load it later without code changes.

## What it does

| | |
|---|---|
| **Detects and predicts** | Rules catch faults that have happened; a trend forecast estimates when a reading will cross its limit, so work can be planned before the line stops. |
| **Writes the ticket from approved steps** | Steps come from the machine's manual, with the page cited on every step and an engineer's approval behind each playbook. An LLM may draft at build time; **none writes instructions while a technician waits** ([ADR-003](docs/adr/0003-no-llm-generated-repair-text-at-runtime.md)). A step that says to measure asks for the value and checks it against the limits written on the manual page ([ADR-148](docs/adr/0148-a-step-can-record-a-measured-value.md)). |
| **Says when it doesn't know** | A symptom with no approved steps gets "not found - see the manual or ask an engineer", never a guess. |
| **Ranks against the shift's load** | A dispatch round (OR-Tools CP-SAT) proposes who does what; the shift lead confirms each placement with one tap, and every ticket says why this job, why now and why this technician. |
| **Fits the plant's systems** | Signals, technicians and shifts load from files; tickets go to the system's own screens, a CMMS adapter or a file. |

## Results

Every figure is produced by a script in this repository on synthetic data.

- **Forecasting:** predicts when a reading crosses its limit with an average
  error of **5.4 minutes** up to an hour ahead, against 13.5 for a simple
  two-point baseline (21 seeds).
- **Dispatch - a mostly negative result, reported as one:** over **7,800
  simulated shifts**, with three technicians every policy lands within about 3%
  of a scheduler that knows every future failure, so CP-SAT barely beats a
  greedy rule. It only clearly helps when one technician is on shift
  ([why](docs/results/diagnosis.md)).
- **Drafting from five real manuals:** 30 of 54 test questions drafted correctly
  (56%) and 2 unsafe drafts - the reason every playbook needs a person's approval before use.
- **Engineering:** 1,763 Python and 60 web tests, real-PostgreSQL tests in CI,
  import boundaries enforced, 141 decision records.

<details>
<summary>All measurements</summary>

| What | Result | Details |
|---|---|---|
| ETA accuracy | MAE 5.4 min within 1 h, 13.9 at 1-3 h (baseline 13.5 / 28.6) | [prediction-baseline](docs/prediction-baseline.md) |
| False forecasts after a start | 0% of starts on three channels, 10% on the noisiest (was 25-62%) | [false-forecasts](docs/results/false-forecasts.md) |
| Dispatch policies | four policies, Holm-corrected; with three technicians all within ~3% of the oracle; with one, CP-SAT loses significantly less than greedy | [results](docs/results/README.md) · [why](docs/results/diagnosis.md) |
| Drafting, held-out set | 12/12 EN, 10/12 TH; unknown symptoms return "not found" | [rag-evaluation](docs/results/rag-evaluation.md) |
| Drafting, five real manuals | 30/54 (56%), 2 unsafe drafts (4%), measured as shipped | [realdocs2](docs/results/realdocs2.md) |
| Machine health ranking | degraded machines ranked first in 39 of 40 draws | [health](docs/results/health.md) |
| End-to-end and accessibility | 7/7 Playwright flows, 0 axe violations on 11 screens | [e2e](docs/results/e2e.md) |
| Second-generation screens | 78% fewer words on the shift lead's board (a UI count, not a usability result) | [before-after](docs/results/before-after.md) |
| Whole system at one commit | every gate green; 1,763 Python + 60 web tests | [final-check](docs/results/final-check.md) |
| Shift lead vs scheduler agreement | no figures yet - needs a trial with a person | [confirmations](docs/results/confirmations.md) |

</details>

## Screens

Each role lands on its own work. The shift lead's board:

<img src="docs/images/board.png" alt="The shift lead's board: jobs waiting for a decision listed on the left, most important first; the selected job on the right with its status buttons, why it exists, why it is ranked there and the cars lost if it waits, the technician the round proposes and why, and one confirm button">

The overview, where a shift lead or an engineer sees the line, the shift's load against the bands in `policy.yaml`, and what to look at first:

<img src="docs/images/overview.png" alt="The overview: counts of machines watched, over threshold, predicted, open orders and free technicians; the shift's load against the light and heavy bands from policy.yaml; the crew on shift; the line in station order with each station's state; and the machines to look at first">

The technician's phone and the operator's report:

<table>
<tr>
<td><img src="docs/images/tech-job.png" width="200" alt="Technician's phone: the job under way at station 4, machine MC-018, cabinet fan running slow, step 2 of 10, with the status buttons and one button to carry on at step 2"></td>
<td><img src="docs/images/tech-step-isolation.png" width="200" alt="An energy-isolation step marked as a hazard: open breaker CP-7 and fit your own lock and tag, with the manual page it comes from and the manual's own sentence"></td>
<td><img src="docs/images/tech-manual.png" width="200" alt="The cited manual page, M-710iC page 2, safety and lockout, opened from the step so the technician can read the source"></td>
<td><img src="docs/images/tech-no-steps.png" width="200" alt="A job with no approved steps: the screen says so and offers to call the engineer, hand over or close, instead of guessing"></td>
<td><img src="docs/images/report.png" width="200" alt="An operator reporting a fault at station 3: machine still running, an abnormal noise, how urgent, and an optional photo"></td>
</tr>
<tr>
<td><sub>The job under way</sub></td>
<td><sub>An isolation step, cited to the manual page</sub></td>
<td><sub>The cited page itself</sub></td>
<td><sub>No approved steps: it says so</sub></td>
<td><sub>An operator's report</sub></td>
</tr>
</table>

<sub>All screenshots are the running system on seeded synthetic data, hence the "ข้อมูลจำลอง" (simulated data) banner. A first visit shows a short guide and a legend ([ADR-145](docs/adr/0145-a-first-visit-reads-without-a-guide.md)).</sub>

<img src="docs/images/engineer-review.png" alt="The engineer's review screen on a desk: a drafted repair procedure as step cards, each marked found on the manual page it cites, and that page beside them with the selected step's words highlighted">

<sub>The engineer's review screen: each drafted step is a card marked found or not found on the manual page it cites, beside that page with the copied words highlighted, before anyone approves it ([ADR-146](docs/adr/0146-the-engineers-review-in-the-second-generation-look.md)). The working screens are in the third-generation look ([ADR-147](docs/adr/0147-the-third-generation-look.md)); the printed ticket and the "not your screen" refusal keep the earlier plain frame, with the synthetic-data label.</sub>

<details>
<summary>Every screen, by role</summary>

| Route | Who | What |
|---|---|---|
| `/work` | technician | My jobs - steps with page citations, isolation points, close, handover, print |
| `/report` | everyone | Report a fault (the only screen an operator has) |
| `/board` | shift lead | Confirm or reassign what the dispatch round proposed, with the reason |
| `/overview` | shift lead, engineer | The line - counts, the shift's load, stations, machine health, what is coming |
| `/machines` | shift lead, engineer | One machine: what watches it, its readings, open and closed jobs, PM, manuals (read-only) |
| `/technicians` | shift lead, engineer | The crew on shift and what each is on (read-only) |
| `/review` | engineer | Approve drafted repair steps against the manual, one machine model at a time |
| `/gaps` | engineer | Symptoms that reached a ticket with no approved steps |
| `/loops` | engineer | What closed jobs and false alarms propose - shown, never applied automatically |
| `/notes` | engineer | Technicians' closing notes, by symptom |
| `/settings` | shift lead, engineer | Plant, rules and policy as loaded - each YAML file with its comments, a validation report, download (read-only, [ADR-151](docs/adr/0151-the-settings-are-shown-not-edited.md)) |

</details>

## Architecture

```mermaid
flowchart LR
    U["Browser<br/>phone · tablet · desktop"] --> W["web<br/>Next.js"]
    W --> A["api<br/>FastAPI"]
    A --> PG[("PostgreSQL<br/>work orders · playbooks<br/>job queue · full-text")]
    A --> Q[("Qdrant<br/>vectors")]

    SIG["Signals<br/>synthetic · CSV replay"] --> RT["worker-runtime<br/>rules · trend ETA · PM schedule<br/>dispatch rounds (CP-SAT)"]
    RT --> PG
    RT --> D["Destinations<br/>own screens · CMMS · file"]

    M["Manuals<br/>content-addressed storage"] --> AU["worker-authoring<br/>ingest · index · draft"]
    AU --> PG
    AU --> Q
    subgraph llm ["isolated network"]
        L["llm-server<br/>Ollama"]
    end
    AU -.->|build time only| L

    classDef client fill:#E3F2FD,stroke:#1E88E5,color:#0D47A1
    classDef app fill:#E8F5E9,stroke:#43A047,color:#1B5E20
    classDef worker fill:#FFF3E0,stroke:#FB8C00,color:#E65100
    classDef store fill:#F3E5F5,stroke:#8E24AA,color:#4A148C
    classDef io fill:#ECEFF1,stroke:#78909C,color:#263238
    classDef llm fill:#FFEBEE,stroke:#E53935,color:#B71C1C,stroke-dasharray:4 3
    class U client
    class W,A app
    class RT,AU worker
    class PG,Q store
    class SIG,M,D io
    class L llm
    style llm fill:transparent,stroke:#E53935,stroke-dasharray:4 3,color:#E53935
```

<sub>🟦 browser · 🟩 web and API · 🟧 workers · 🟪 data stores · ⬜ data in and out · 🟥 language model, isolated</sub>

- **"No LLM at run time" is enforced, not promised.** Only `worker-authoring`
  can reach the language model, on its own network, and an import-lint rule
  keeps `llm/` out of everything else
  ([ADR-003](docs/adr/0003-no-llm-generated-repair-text-at-runtime.md),
  [ADR-029](docs/adr/0029-where-the-models-run.md)). The current drafter is
  extractive, so `llm-server` is deployed but unused.
- **Retrieval** fuses Qdrant vectors and PostgreSQL full-text on rank.
- **The job queue is a PostgreSQL table** (`SKIP LOCKED`), so a job and its
  result commit together.
- Eight Compose services, on-premise only; the browser reaches only `web`, and
  `api` listens on loopback.

**Stack:** Python · FastAPI · PostgreSQL (plain SQL, no ORM) · Qdrant ·
OR-Tools CP-SAT · Next.js · Docker ([ADR-008](docs/adr/0008-technology-stack.md)).

## Quick start

On a machine with Docker and about 10 GB free:

```bash
cp .env.example .env     # then change POSTGRES_PASSWORD
uv run python scripts/rehearse.py --fresh
```

This brings up the stack, seeds it, checks the screens and waits until there is
work to show. Open http://localhost:3000 and follow the
[demo walkthrough](docs/demo.md). Installation and backup: [install](docs/install.md).

Development:

```bash
uv sync
uv run pytest -m "not db"                          # no database needed
DATABASE_URL=postgresql://... uv run pytest -m db  # real PostgreSQL
uv run ruff check . && uv run mypy && uv run lint-imports
```

## Limitations

- **No plant data.** `SyntheticSource` generates the demo and warns at boot;
  `ReplaySource` loads a CSV export ([plant-data](plant-data/README.md)); a live
  OPC UA source does not exist.
- **Not yet tried by a technician.** One production-line engineer reviewed the
  first screens, which led to the rebuild; the new screens cover 57 of 107
  requirements ([traceability](docs/design/TRACEABILITY.md), [ADR-014](docs/adr/0014-report-and-technician-trial-are-reserved-unconditionally.md)).
- **Drafting is not measured on the plant's manuals**, which are under NDA. The
  two-manual figures (9/9, 8/9) came after fixes made on those same questions.
- **The drafter is extractive** - it quotes the best page; the model server is
  deployed but unused.
- **PM history is unknown**, so on day one every PM task is due; real dates load
  with `scripts/import_plant_data.py --pm-history`.
- **Readings are kept for a day** ([ADR-152](docs/adr/0152-the-readings-are-kept-for-the-chart.md)),
  enough for the machine page's trend chart and not for long-term analysis.
  Parts and stock, run hours and break times have no source and are not shown
  ([PROGRESS](docs/redesign-2026-12/PROGRESS.md#left-out-on-purpose-no-data-source)).
- **The improvement loops only propose.** Duration and threshold changes are
  shown to an engineer and applied by hand
  ([ADR-087](docs/adr/0087-the-improvement-loops-get-a-screen-and-no-write-path.md)).
- **Backup and restore were run once**, on the demo stack, not on an
  installation in use; the run found a race in the restore steps, now fixed
  ([install](docs/install.md#restoring)).

## How this was built

The code, tests and documents were written by an AI coding agent, Claude Code,
working under rules the owner (the student) set in [`CLAUDE.md`](CLAUDE.md),
[`.claude/autonomy.md`](.claude/autonomy.md) and the
[decision records](docs/adr/README.md). On 2026-09-27 the owner handed the work
to the agent and told it to decide without asking
([ADR-090](docs/adr/0090-the-owner-hands-the-work-to-an-agent-and-the-loop-machinery-goes.md)).

What the owner decided or did, as the repository records it:

- Took the problem from the advisor's brief and wrote the Thai working notes the
  code is built against ([from-the-working-notes](docs/from-the-working-notes.md)).
- Tried the system first himself ([ADR-092](docs/adr/0092-the-owner-tries-it-first.md)),
  ran the [trial protocol](docs/trial-protocol.md) on 27 and 30 September and
  failed it both times; those verdicts are why every screen is in plain Thai
  ([owner-trial](docs/results/owner-trial.md), [ADR-093](docs/adr/0093-what-a-person-reads-is-thai-and-familiar.md)).
- Asked two questions the records answer: whether the engineer must know more
  than the technician ([ADR-121](docs/adr/0121-drafting-starts-by-itself-and-must-be-about-the-symptom.md)),
  and whether rank fusion is still needed once a reranker exists
  ([ADR-104](docs/adr/0104-numbers-the-report-can-stand-on.md)).
- Decided every gate of the screen redesign that followed the first outside
  review of the old screens (17 November 2026); its reviewers were AI agents
  that had not built what they reviewed ([design record](docs/design/README.md),
  [ADR-133](docs/adr/0133-the-screens-are-rebuilt-on-one-design-system.md)).

## Documentation

| Document | Purpose |
|---|---|
| [docs/demo.md](docs/demo.md) | What to click, in what order, as whom |
| [docs/install.md](docs/install.md) | Installation, configuration, backup |
| [docs/contracts.md](docs/contracts.md) | `Signal`, `Finding`, `Playbook`, `WorkOrder` and the resource contracts |
| [docs/invariants.md](docs/invariants.md) | The fifteen invariants the principles turn into |
| [docs/results/](docs/results/README.md) | Every measurement, with the script that produced it |
| [docs/adr/](docs/adr/README.md) | Design decisions - start with ADR-003, [ADR-011](docs/adr/0011-load-ratio-switches-dispatch-behaviour.md), [ADR-020](docs/adr/0020-predictions-from-trend-extrapolation-measured-on-synthetic-data.md) |
| [docs/design/](docs/design/README.md) | Requirements and review rounds behind the second-generation screens |
| [docs/trial-protocol.md](docs/trial-protocol.md) | How a technician trial is run |

<details>
<summary>Repository layout</summary>

```
src/pdm/contracts/       data contracts as types (imports nothing else)
src/pdm/signals/ triggers/   layer 1: signal sources, rules, trend prediction
src/pdm/retrieval/ authoring/ llm/   build-time RAG and drafting
src/pdm/playbooks/ work/ layer 2: approved playbooks, work orders, closing
src/pdm/dispatch/        layer 3: load gate, score, CP-SAT, proposals
src/pdm/sinks/           layer 4: own screens, CMMS adapter, file
src/pdm/sim/ baselines/  discrete-event simulator and policy comparison
src/pdm/api/ workers/    FastAPI app, worker-runtime, worker-authoring
web/                     Next.js screens
config/                  plant.yaml, policy.yaml, rules.yaml
fixtures/corpus/         synthetic manuals with their own answer key
docs/adr/                decision records, append-only
```

</details>

## Licence

All rights reserved. Public so it can be read and assessed; not open source.
Copying, modifying, redistributing or use in a plant or product needs written
permission - see [LICENSE](LICENSE). A research prototype: nothing it produces
is for use on real equipment.
