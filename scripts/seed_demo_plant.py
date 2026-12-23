"""Seed the demo plant: a body shop in the middle of its shift, whatever the hour (ADR-156).

    CONFIG_DIR=fixtures/plants/demo-body-shop DATABASE_URL=... STORAGE_DIR=... \\
        uv run python scripts/seed_demo_plant.py

Three lines, forty machines, twelve technicians on three shifts, and three weeks
of work behind them, ending at the moment this runs. It takes about half a minute: the
weeks are worked through by the system's own services on a moving clock
(`fixtures/demo_plant/days.py`), not typed into tables.

**Everything it writes is invented, passwords included, and they are printed
here and in `docs/demo.md`.** It is for a demo on a machine with nothing to lose.
It refuses a database that already holds an account, so it cannot be run over a
plant's own, and a configuration that is not the demo plant's.

Afterwards, keep the floor alive with `worker-runtime` under
`SIGNAL_SOURCE=synthetic SIGNAL_SCENARIO=demo-plant`.
"""

from __future__ import annotations

import os
import sys
import time
from collections import Counter
from pathlib import Path
from typing import Any

from psycopg import Connection, connect

from fixtures.corpus import CORPUS
from fixtures.demo_plant.days import LIVE, WEEKS, PlantDays
from fixtures.demo_plant.people import DESK, EVERYONE, TECHNICIANS
from fixtures.demo_plant.playbooks import Procedure, procedures, waiting_for_review
from pdm.authoring.service import Ingest
from pdm.contracts import DocumentId, MachineModel, Role, SymptomCode, Technician
from pdm.dispatch import repo as dispatch_repo
from pdm.platform.auth.service import Authentication, LocalAccounts
from pdm.platform.clock import Clock, SimulatedClock, SystemClock
from pdm.platform.config import Config, load_config
from pdm.platform.documents import DocumentLibrary
from pdm.platform.jobs import JobClass, JobKind
from pdm.platform.jobs import repo as jobs
from pdm.platform.objects import FilesystemObjectStore, storage_root
from pdm.playbooks import PlaybookStore
from pdm.playbooks import repo as playbooks
from pdm.playbooks.domain import ProposalOrigin

DEMO_CONFIG = Path("fixtures/plants/demo-body-shop")
ENGINEER = DESK[1].user


def people(conn: Connection[Any], config: Config, clock: Clock) -> None:
    auth = Authentication(LocalAccounts(), clock)
    for person in EVERYONE:
        auth.create_account(
            conn,
            user=person.user,
            display_name=person.name,
            role=person.role,
            password=person.password,
        )
        if person.role is Role.TECHNICIAN:
            dispatch_repo.add_technician(
                conn,
                Technician(user=person.user, skills=frozenset(person.skills)),
                known_skills=config.skills,
                now=clock.now(),
            )


def manuals(conn: Connection[Any], clock: Clock) -> dict[str, DocumentId]:
    """Store both manuals, index their pages, and queue the vectors for the worker.

    The pages are read here so that a cited page opens at once. The vector half
    needs the embedding model, which only `worker-authoring` loads; the job it
    claims replaces these rows with the same ones and adds the vectors.
    """
    library = DocumentLibrary(FilesystemObjectStore(storage_root()), clock)
    stored = {}
    for document in CORPUS.documents:
        row = library.add(
            conn,
            content=document.path.read_bytes(),
            filename=document.filename,
            content_type="application/pdf",
            machine_model=document.machine_model,
            title=document.title,
            uploaded_by=ENGINEER,
            edition=document.edition,
        )
        Ingest(library).run(conn, row.document_id)
        jobs.enqueue(
            conn,
            job_class=JobClass.AUTHORING,
            kind=JobKind.INGEST.value,
            payload={"document_id": row.document_id},
            now=clock.now(),
        )
        stored[str(document.machine_model)] = row.document_id
    return stored


def _file(conn: Connection[Any], one: Procedure, clock: Clock, reason: str) -> int:
    return playbooks.add_proposal(
        conn,
        symptom_code=one.symptom_code,
        machine_model=one.machine_model,
        origin=ProposalOrigin.DRAFTED,
        outcome="repair",
        steps=one.steps,
        tools=one.tools,
        proposed_skill=one.skill,
        proposed_minutes=one.minutes,
        rejected=(),
        reason=reason,
        created_at=clock.now(),
        created_by=None,
    ).proposal_id


def approved_steps(
    conn: Connection[Any], config: Config, clock: Clock, documents: dict[str, DocumentId]
) -> int:
    """Through the review queue and the approval, not into the served table."""
    store = PlaybookStore(clock, skills=config.skills)
    ready = procedures(documents["R-2000iC"], documents["M-710iC"])
    for one in ready:
        store.approve(
            conn,
            _file(conn, one, clock, "ข้อมูลสาธิต: ขั้นตอนจากหน้าคู่มือที่อ้าง"),
            approver=ENGINEER,
            approver_role=Role.ENGINEER,
            thai_steps=one.thai,
            thai_tools=one.tools_thai,
        )
    return len(ready)


def desk_of_the_engineer(
    conn: Connection[Any], clock: Clock, documents: dict[str, DocumentId]
) -> None:
    """What is waiting for the engineer: one draft to check, one symptom not found."""
    _file(
        conn,
        waiting_for_review(documents["M-710iC"]),
        clock,
        "ข้อมูลสาธิต: ร่างจากคู่มือหน้า 2 และ 6 รอวิศวกรตรวจ",
    )
    playbooks.add_proposal(
        conn,
        symptom_code=SymptomCode("SYM-031"),
        machine_model=MachineModel("M-710iC"),
        origin=ProposalOrigin.DRAFTED,
        outcome="not_found",
        steps=(),
        tools=(),
        proposed_skill=None,
        proposed_minutes=None,
        rejected=(),
        reason="ไม่พบเรื่องรอบการทำงานช้าในคู่มือของรุ่น M-710iC ให้ถามวิศวกรผู้เชี่ยวชาญหรือหาคู่มือเพิ่ม",
        created_at=clock.now(),
        created_by=None,
    )


def report(conn: Connection[Any]) -> str:
    counts: Counter[str] = Counter()
    for status, number in conn.execute("SELECT status, count(*) FROM work_order GROUP BY status"):
        counts[str(status)] = int(number)
    waiting = conn.execute("SELECT count(*) FROM playbook_proposal WHERE status = 'pending'")
    drafts = waiting.fetchone()
    assert drafts is not None
    return (
        f"  work orders   {sum(counts.values())}: "
        + ", ".join(f"{number} {status}" for status, number in sorted(counts.items()))
        + f"\n  for review    {drafts[0]}"
    )


def main() -> int:
    url = os.environ.get("DATABASE_URL")
    if not url:
        print("DATABASE_URL is not set")
        return 1
    config = load_config(Path(os.environ.get("CONFIG_DIR", str(DEMO_CONFIG))))
    if set(config.lines) != set(load_config(DEMO_CONFIG).lines):
        print(f"CONFIG_DIR is not the demo plant; set CONFIG_DIR={DEMO_CONFIG}")
        return 1

    began = time.perf_counter()
    now = SystemClock().now()
    before = SimulatedClock(now - WEEKS)
    with connect(url) as conn:
        if conn.execute("SELECT count(*) FROM account").fetchone() != (0,):
            print("this database already has accounts; the demo plant is seeded into an empty one")
            return 1
        people(conn, config, before)
        documents = manuals(conn, before)
        written = approved_steps(conn, config, before, documents)
        days = PlantDays(conn, config, now)
        days.run()
        desk_of_the_engineer(conn, days.clock, documents)
        conn.commit()
        summary = report(conn)

    print(f"the demo plant, as of {now.astimezone(config.timezone):%Y-%m-%d %H:%M} plant time")
    print(
        f"  {len(config.lines)} lines, {len(config.stations)} stations, "
        f"{sum(len(one.machine_ids) for one in config.stations.values())} machines"
    )
    print(f"  {len(TECHNICIANS)} technicians on three shifts, {written} approved procedures")
    print(
        f"  {WEEKS.days} days of work, the last {LIVE.total_seconds() / 3600:.0f} h with readings"
    )
    print(summary)
    print("\nsign in as (all invented, for a demo only):")
    for person in EVERYONE:
        print(f"  {person.user:8} {person.role.value:11} {person.password}")
    print(f"\n{time.perf_counter() - began:.0f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
