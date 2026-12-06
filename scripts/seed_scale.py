"""Seed a database for the scale fixture (PLAN section 7.2): tests and screenshots only.

Run against a fresh, migrated database, with `CONFIG_DIR` naming a directory
whose `plant.yaml` is `fixtures/plants/body-shop-4-lines.yaml`. Writes a shift
lead and twelve technicians (four on each of the three shifts, every shift
from now to this time tomorrow), raises Findings on a few machines on each
line, reports 150 faults across the floor, and runs one round - so the
overview has every station state and the board has more than fifty rows.

    CONFIG_DIR=/tmp/scale-config DATABASE_URL=... uv run python scripts/seed_scale.py

Refuses any database that already has accounts: it is never run on the demo.
"""

from __future__ import annotations

import os
import sys
from datetime import timedelta
from pathlib import Path

from psycopg import connect

from pdm.contracts import (
    ComponentLabel,
    Finding,
    FindingKind,
    MachineId,
    Role,
    RuleId,
    Severity,
    ShiftAssignment,
    SkillId,
    SymptomCode,
    Technician,
    UserId,
)
from pdm.contracts.resources import ShiftWindow, shift_at
from pdm.dispatch import repo as dispatch_repo
from pdm.dispatch.service import DispatchRounds
from pdm.platform.auth.service import Authentication, LocalAccounts
from pdm.platform.clock import SystemClock
from pdm.platform.config import load_config
from pdm.platform.config.schema import RuleConfig
from pdm.triggers import repo as triggers
from pdm.work import WorkOrders

SUPERVISOR = (UserId("sup-1"), "อนันต์ (สเกล)", "demo-supervisor")
ENGINEER = (UserId("eng-1"), "พิม (สเกล)", "demo-engineer")
TECHNICIANS = tuple((UserId(f"tech-s{n:02d}"), f"ช่างสเกล {n:02d}") for n in range(1, 13))
TECH_PASSWORD = "demo-technician"
REPORTS = 150


def main() -> int:
    url = os.environ.get("DATABASE_URL")
    if not url:
        print("DATABASE_URL is not set")
        return 1
    config = load_config(Path(os.environ.get("CONFIG_DIR", "config")))
    if len(config.stations) < 100:
        print("CONFIG_DIR is not the scale fixture (fewer than 100 stations); see the docstring")
        return 1
    clock = SystemClock()
    now = clock.now()
    auth = Authentication(LocalAccounts(), clock)
    fallback = {str(model): dict(rows) for model, rows in config.policy.fallback_minutes.items()}
    orders = WorkOrders(clock, fallback_minutes=fallback, wording=config.wording())
    skills = frozenset(SkillId(str(skill)) for skill in config.skills)

    windows: list[ShiftWindow] = []
    for hour in range(25):
        found = shift_at(config.shifts.values(), now + timedelta(hours=hour), config.timezone)
        if found is not None and all(
            (found.shift_id, found.on_date) != (w.shift_id, w.on_date) for w in windows
        ):
            windows.append(found)

    with connect(url) as conn:
        if conn.execute("SELECT count(*) FROM account").fetchone() != (0,):
            print("this database already has accounts; seed_scale.py runs only on an empty one")
            return 1
        for (user, name, password), role in (
            (SUPERVISOR, Role.SUPERVISOR),
            (ENGINEER, Role.ENGINEER),
        ):
            auth.create_account(conn, user=user, display_name=name, role=role, password=password)
        shift_ids = sorted({w.shift_id for w in windows})
        for index, (user, name) in enumerate(TECHNICIANS):
            auth.create_account(
                conn, user=user, display_name=name, role=Role.TECHNICIAN, password=TECH_PASSWORD
            )
            dispatch_repo.add_technician(
                conn, Technician(user=user, skills=skills), known_skills=skills, now=now
            )
            # Four on each shift.
            mine = shift_ids[index % len(shift_ids)] if shift_ids else None
            for window in windows:
                if window.shift_id == mine:
                    dispatch_repo.assign_to_shift(
                        conn,
                        ShiftAssignment(
                            shift_id=window.shift_id,
                            on_date=window.on_date,
                            technician=user,
                            available_minutes=480,
                        ),
                    )

        machines = [
            (m, station) for station in config.stations.values() for m in station.machine_ids
        ]
        # The first plain threshold rule each model has: the one a Finding cites.
        rules: dict[str, RuleConfig] = {}
        for rule in config.rules.rules:
            if rule.threshold is not None and str(rule.component) != "unknown":
                rules.setdefault(str(rule.machine_model), rule)
        raised: set[str] = set()
        # Two machines a line over a threshold, one a line forecast to cross.
        for line_id in sorted(config.lines):
            on_line = [m for m, station in machines if str(station.line_id) == str(line_id)]
            for offset, kind in (
                (3, FindingKind.DETECTED),
                (len(on_line) // 2, FindingKind.DETECTED),
                (len(on_line) - 5, FindingKind.PREDICTED),
            ):
                machine = MachineId(on_line[offset])
                rule = rules[str(config.model_of(machine))]
                finding = Finding(
                    machine_id=machine,
                    component=ComponentLabel(rule.component),
                    symptom_code=SymptomCode(rule.symptom_code),
                    severity=Severity(rule.severity),
                    rule_id=RuleId(rule.rule_id),
                    detected_at=now - timedelta(minutes=25),
                    evidence={
                        "value": round(rule.threshold * 1.08, 1),
                        "threshold": rule.threshold,
                        "comparison": rule.comparison,
                        "metric_name": rule.metric_name,
                        "measured_at": now.isoformat(),
                    },
                    kind=kind,
                    eta=now + timedelta(hours=3) if kind is FindingKind.PREDICTED else None,
                    eta_confidence=timedelta(minutes=40) if kind is FindingKind.PREDICTED else None,
                )
                ref = triggers.raise_finding(conn, finding)
                orders.from_finding(
                    conn, finding, finding_ref=ref, machine_model=config.model_of(machine)
                )
                raised.add(str(machine))
        # 37 is prime to 400, so these are all different machines.
        reported = 0
        for n in range(len(machines)):
            if reported == REPORTS:
                break
            machine = MachineId(machines[(n * 37) % len(machines)][0])
            if str(machine) in raised:
                continue
            reported += 1
            orders.from_report(
                conn,
                machine_id=machine,
                machine_model=config.model_of(machine),
                severity=(Severity.LOW, Severity.MEDIUM, Severity.HIGH)[n % 3],
                reported_by=SUPERVISOR[0],
                reporter_name=SUPERVISOR[1],
                description=f"รายงานสเกล {reported}",
            )
        report = DispatchRounds(clock, config).run(conn)
        conn.commit()
    print(
        f"seeded: {len(TECHNICIANS)} technicians, {REPORTS} reports,"
        f" round proposed {len(report.proposed)}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
