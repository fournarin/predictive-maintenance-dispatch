# Running the demo

What to click, in what order, and as whom. Written for the two meetings this
system exists for - the advisor's, which ADR-007 asks to be able to negotiate
with, and the trial with a technician, which ADR-014 reserves unconditionally.

Everything below is in English because the repository is; the screen labels are
quoted in Thai because that is what is on the screen.

## Before anybody is in the room

```
uv run python scripts/rehearse.py --fresh
```

That is `scripts/rehearse.py` (ADR-067): it destroys this stack's volumes, brings
all seven containers up, seeds the accounts and the manuals, runs the
`web/check-*.py` screen checks in the order the seeding allows, and then replaces
the small world those checks left with the **demo plant** (ADR-156) and starts
`worker-runtime` on it.

That last step is the difference between a stack whose screens answer and a stack
with something on them. The checks each seed their own world and truncate it
again, so passing them proves the screens work and says nothing about what a
person will see; the run ends when `scripts/demo_ready.py` finds work waiting
for the shift lead, and fails naming the link that is missing if it never
arrives.

Expect the first run to take a while, and to need room: it builds two images and
pulls three, and between the layers, the build cache and the volumes it wants
**something like ten gigabytes free**. Finding that out the hard way costs more
than a `docker system df` beforehand does - a Docker daemon that hits a full disk
mid-pull stops answering and has to be restarted.

It ends with one line per check saying `ok` or `FAIL`, and the output of each
check above them.

**What it leaves behind**, whatever time of day it is run:

| | |
|---|---|
| floor | 3 lines, 20 stations, 40 machines (`fixtures/plants/demo-body-shop/`) |
| people | 17: a shift lead, an engineer, 3 operators, 12 technicians on three shifts |
| manuals | 2, both synthetic, 19 chunks indexed |
| approved procedures | 4, each step a sentence of the page it cites |
| work orders | about 390 over three weeks, nearly all closed |
| open now | 3 jobs under way, 4 proposals waiting for the shift lead, 1 set aside |

The jobs under way are at three different places on purpose: one technician is
about to lock a breaker, one is measuring a belt, one is regreasing an axis. The
proposals are led by an open safety interlock on the roof station, which has no
approved steps because neither manual describes that fault; its ticket says so.

None of it was typed in. `scripts/seed_demo_plant.py` runs three weeks through the
system's own services on a moving clock and stops at the present, so the floor is
mid-shift whenever it is seeded, and `worker-runtime` carries on from there: a
sensor whose job is closed goes back to normal a minute later. It is **not** the
plant the measurements were made on; that is still `config/`.

Without `--fresh` it reuses whatever volumes are already there, which is faster
and proves less. The report says which of the two happened.

Drive it by hand instead with the plain Compose commands:

```
docker compose --env-file .env.example up -d
docker compose --env-file .env.example logs -f api
docker compose --env-file .env.example down
```

For a real installation, copy `.env.example` to `.env` and change the password
in it first. `--env-file .env.example` is for a demo on a machine that has
nothing to lose.

## The people

`scripts/seed_demo_plant.py` prints these, and they are in the repository on
purpose. They are for a demo on a machine that has nothing to
lose, and they are not secrets.

**A plant machine is seeded by the other script.** `scripts/seed_demo.py`
generates a password per account and prints it once, because the api and web
ports are published and an account whose password is on GitHub can confirm work
orders from anywhere on the network it is installed on. The demo plant's seed
refuses a database that already has an account in it.

| Sign in as | Password | Role | Offered |
|---|---|---|---|
| `tech-1` | `demo-technician` | สมชาย, technician | งานของฉัน · แจ้งซ่อม (phone screens, no sidebar) |
| `tech-2` | `demo-technician-2` | วิชัย, technician | งานของฉัน · แจ้งซ่อม |
| `tech-3` | `demo-technician-3` | พิมพ์ชนก, technician | งานของฉัน · แจ้งซ่อม |
| `eng-1` | `demo-engineer` | ปราณี, engineer | ภาพรวม · เครื่องจักร · ช่าง, and under วิศวกร: ตรวจขั้นตอน · ยังไม่มีขั้นตอน · ข้อเสนอปรับค่า · บันทึกจากช่าง |
| `sup-1` | `demo-supervisor` | อนันต์, supervisor | ภาพรวม · ใบงาน · เครื่องจักร · ช่าง · แจ้งซ่อม |
| `op-1` | `demo-operator` | มาลี, operator | แจ้งซ่อม |

`tech-1` to `tech-4` are on the shift that is running when the demo is seeded;
`tech-5` to `tech-12` are the next two shifts, with passwords in the same pattern,
and `op-2` and `op-3` are `demo-operator-2` and `demo-operator-3`.

The desk roles get these as a sidebar on the left, which can be collapsed and
remembers that per browser; Ctrl+K (⌘K on a Mac) searches routes and machine IDs.
A technician and an operator get phone screens with a back button and no sidebar.

The web app is at **http://localhost:3000**, the API at
**http://localhost:8000** (its `/docs` is the interactive one).

## The order to click in

1. **Sign in as `op-1`** → **แจ้งซ่อม** (`/report`). An operator is offered
   exactly one screen and it is this one: pick a machine, say how bad it is, say
   what you saw. Send it and the answer is a ticket number and the sentence that
   a shift lead still releases it (ADR-071, ADR-077).

   Two things are worth saying while it is on screen. **`critical` is not on it**
   - a report may be low, medium or high, because `high` already clears the load
   gate on a heavy shift and the level above it is reserved for a rule that
   measured something. And **the operator is offered nothing else**: no review
   queue, no line overview. Try `/review` in the address bar and the API refuses
   it and records the refusal, which is ADR-024's table enforced rather than
   described.

   Report the same machine twice to see the third refusal: the second is turned
   back naming the fault already open - machine and what it is, one line each; a
   PM due on the machine does not count - with one button to say it is a
   different fault. That is what stops four people seeing one stopped line from producing
   four tickets.
2. **Sign in as `eng-1`** → **ภาพรวม** (`/overview`). A row of counts (machines
   watched, over threshold, predicted, open orders, technicians free), the shift's
   load against the two bands `policy.yaml` sets, the line drawn in station order
   with its buffers, a lamp per station, and machine health as two lists that are
   never blended (ADR-063, ADR-072). **เครื่องจักร** opens any machine: what
   `rules.yaml` watches on it, what an open Finding read, its open and closed jobs,
   its PM tasks and its manuals. **ช่าง** lists the crew on shift and what each is
   on. Both are read-only.
3. **Still as `eng-1`**, ask for a draft and then approve it. This is the walk
   that makes ADR-003 something a person watches rather than a claim they are
   asked to accept.

   **ยังไม่มีขั้นตอน** (`/gaps`) lists the symptoms nothing serves. Open
   **ขอร่างใหม่** on one of them and say what to ask the manual - the field
   starts with the symptom's own words, because `SYM-014` retrieves nothing and
   "belt motor running above 85 degrees" retrieves the page (ADR-040, ADR-121). The button is an engineer's
   only: drafting runs the reranker on the authoring worker, about 20-30 seconds
   a draft on CPU (ADR-097).

   Ask **in Thai**: a Thai question of an English manual is the cross-lingual case
   the embedding model was chosen for (ADR-029, ADR-035), and it is the case the
   plant will actually use.

   The four faults with a manual page behind them are already approved, and one
   draft is waiting in the queue (the monthly cabinet filter). To ask for a fresh
   one, keep the figure in the question: it is what the drafter uses to choose the
   page (ADR-089).

   Then **ตรวจขั้นตอน** (`/review`): each drafted step as a card, marked found or
   not found on the page it cites, beside that page in the manual viewer with
   the copied words highlighted (ADR-146), and approve (with an optional edit of
   the text first), send back or dismiss (ADR-064).
   Approve it, and the next ticket for that symptom carries those steps with
   their page numbers instead of a fallback estimate - which is principle 2 in
   one screen.

   Three things worth saying while it is open. The drafter has **no model in it**:
   `worker-authoring` builds `ExtractiveDrafter`, which picks the page that
   states the question's figures, prefers one with a numbered procedure, and
   quotes it, so what is on screen is text from the manual rather than
   text about it (ADR-037 §9). The queue fills only after `worker-authoring` has
   indexed the manuals - `seed_demo.py` queues them as it stores them, and the
   first pass takes a minute.

   The same tab is the argument for principle 5 in one screen: a system that
   lists what it cannot answer. And ask once for something the manuals do not cover - "cycle time ค่อย ๆ
   สูงขึ้นเกิน 62 วินาที" on the M-710iC. The queue files it as **not found**
   rather than a draft, which is principle 5 on screen: a gap in the manuals is
   something a person has to see, not a guess to reject.
4. **Sign in as `sup-1`**: the shift lead lands on **ใบงาน** (`/board`), a list
   on the left and the selected job on the right. The tabs **ต้องทำ**,
   **กำลังซ่อม** and **เสร็จแล้ว** split the work, and ต้องทำ groups it under
   **รอคุณตัดสินใจ**, **ระบบกันไว้ก่อน** and **คุณพักไว้** (ADR-093). The job on
   the right says why it exists and why it is ranked there, kept apart (ADR-005),
   with the technician the round proposes and why, and the playbook the
   technician will get. The report from step 1 is in the queue behind this
   panel: the job the operator raised reaches a technician only once somebody
   here has released it, which is the whole of the sentence above. Every placement a round decides waits here for the
   shift lead, which is what the advisor asked for on 2026-08-23 - a person
   presses first, and automatic approval is a switch to be thrown later on
   evidence (ADR-071). Confirm one and it becomes the technician's; reject it
   with a reason and it is back in the queue for the next round.
5. **Sign in as `tech-1`**: the technician lands on **งานของฉัน** (`/work`). One job, why it exists, why
   it is ranked where it is, its steps, and closing it in two taps (ADR-061,
   ADR-062). Open this one on a phone if there is one in the room; it is built
   for a screen at a machine, without JavaScript. **พิมพ์ใบงาน** prints the
   same ticket on one page.

## What the demo cannot show yet, and why

Say these rather than letting somebody find them.

- **The four approved procedures were not drafted in front of anybody.** The seed
  files them as an engineer would have approved them, each step a sentence of the
  page it cites, so the demo does not open on a floor without steps. Drafting
  itself is step 3 above. A draft is written the first time a ticket is issued for a symptom with
  no approved steps on that machine model, with the rule's own title as the
  question (ADR-121), or when an engineer asks for one from the gaps panel in
  step 3. It asks once per symptom and model, and never again by itself after a
  draft has come back: each draft costs 20-30 seconds of the authoring worker's
  CPU (ADR-097).

  It is **not** waiting on a model server. `worker-authoring` builds its drafter
  as `ExtractiveDrafter()` - the backend with no model in it (ADR-037 §9) - and
  nothing in this repository constructs the `llm-server` one. That container runs
  and currently serves nothing, which is worth saying out loud rather than
  implying a capability the stack does not have.

  The **embedding** model is a different thing and does ship: it is baked into
  the image at build time (ADR-079), so a machine with no route to the internet
  indexes a manual rather than failing at the first one with a TLS error that
  says nothing about a model.
- **The demo's people and its three weeks are invented** (ADR-156). The roster runs
  for two weeks after the seed; a demo left up longer than that has nobody on
  shift, and is seeded again. On a plant install the roster comes from the plant's
  file (ADR-091).
- **Every work order in this demo is about a machine that is not there.**
  `SIGNAL_SOURCE=synthetic` in `.env.example`, and `worker-runtime` says so in a
  warning at boot. On screen a synthetic ticket is indistinguishable from a real
  one, so this is worth saying out loud before the first one appears rather than
  after somebody asks which line it came from.

## When something does not start

- `docker compose --env-file .env.example ps` - which containers are up, and
  which exited.
- `docker compose --env-file .env.example logs api` (or `web`, `migrate`,
  `worker-runtime`) - `migrate` is the one to read first if the API answers
  `/health` but signing in fails.
- Ports 3000 and 8000 are published on the host. Another stack already using
  them is the most common reason the rehearsal reports that nothing answered.
- A Docker daemon that met a full disk mid-pull stops answering altogether and
  has to be restarted before anything here works. `docker system df` first, and
  see the space this wants, above.
