"""The plant's configuration as the system loaded it, read-only (PHASE-2 item 4, ADR-151).

The three YAML files are the source: real data loads by replacing them, with no
code change (CLAUDE.md), and their comments carry each value's provenance. So
this shows the files themselves - comments included - beside the tables the
loaded `Config` resolves them into, and says whether the files on disk still
validate and still match what was loaded at boot. Nothing here writes a file:
editing from a screen has safety weight and waits for the owner (ADR-151).
"""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel

from pdm.api.deps import Plant, requires
from pdm.contracts import Role
from pdm.platform.auth.domain import Account
from pdm.platform.config import Config, ConfigError, load_config
from pdm.platform.config.loader import PLANT_FILE, POLICY_FILE, RULES_FILE

router = APIRouter(tags=["settings"])

FILES = (PLANT_FILE, RULES_FILE, POLICY_FILE)
_READERS = (Role.ENGINEER, Role.SUPERVISOR)


class ConfigFile(BaseModel):
    name: str
    text: str
    sha256: str
    # False when the file on disk is not the one the API loaded at boot: a
    # changed file takes effect only on restart. The workers load the same
    # files at their own boot, which this cannot see (ADR-151).
    as_loaded: bool
    # False when the file is missing or cannot be read as UTF-8 text.
    readable: bool = True


class MachineRow(BaseModel):
    machine_id: str
    model: str
    station_id: str
    station_name: str | None
    line_id: str


class ShiftRow(BaseModel):
    shift_id: str
    starts_at: str
    ends_at: str


class SkillRow(BaseModel):
    skill: str
    name: str | None


class RuleRow(BaseModel):
    rule_id: str
    machine_model: str
    component: str
    metric: str
    comparison: str
    threshold: float
    for_seconds: int
    severity: str
    safety_critical: bool


class Settings(BaseModel):
    timezone: str
    files: tuple[ConfigFile, ...]
    # The files on disk, validated now by the same loader the API booted with.
    valid: bool
    problems: tuple[str, ...]
    machines: tuple[MachineRow, ...]
    shifts: tuple[ShiftRow, ...]
    skills: tuple[SkillRow, ...]
    rules: tuple[RuleRow, ...]
    measure_attempts: int
    # Where a placed ticket goes (policy.yaml `sinks.destination`, ADR-069).
    destination: str


def _directory(request: Request) -> Path:
    return Path(request.app.state.config_dir)


def _digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def digest_of(path: Path) -> str:
    """The file's digest as read at boot."""
    return _digest(path.read_text(encoding="utf-8"))


@router.get("/settings", response_model=Settings)
def settings(
    request: Request,
    config: Plant,
    account: Annotated[Account, Depends(requires(*_READERS, action="read_settings"))],
) -> Settings:
    """What the system runs on, and whether the files still say the same."""
    directory = _directory(request)
    loaded: dict[str, str] = request.app.state.config_digests
    files = []
    unreadable: list[str] = []
    for name in FILES:
        try:
            text = (directory / name).read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as error:
            # The case the report is for: say so, rather than fail the page.
            unreadable.append(f"{name}: อ่านไฟล์ไม่ได้ ({type(error).__name__})")
            files.append(ConfigFile(name=name, text="", sha256="", as_loaded=False, readable=False))
            continue
        digest = _digest(text)
        files.append(
            ConfigFile(name=name, text=text, sha256=digest, as_loaded=loaded.get(name) == digest)
        )
    problems: tuple[str, ...] = tuple(unreadable)
    if not problems:
        try:
            load_config(directory)
        except ConfigError as error:
            problems = tuple(error.problems)
        except (OSError, UnicodeDecodeError) as error:
            problems = (f"อ่านไฟล์ตั้งค่าไม่ได้ ({type(error).__name__})",)
    return Settings(
        timezone=config.plant.timezone,
        files=tuple(files),
        valid=not problems,
        problems=problems,
        machines=_machines(config),
        shifts=tuple(
            ShiftRow(
                shift_id=str(one.shift_id),
                starts_at=one.starts_at.strftime("%H:%M"),
                ends_at=one.ends_at.strftime("%H:%M"),
            )
            for one in config.shifts.values()
        ),
        skills=tuple(
            SkillRow(skill=str(one), name=config.plant.skill_names.get(one))
            for one in sorted(config.skills)
        ),
        rules=tuple(
            RuleRow(
                rule_id=str(one.rule_id),
                machine_model=str(one.machine_model),
                component=str(one.component),
                metric=one.metric_title or one.metric_name,
                comparison=one.comparison,
                threshold=one.threshold,
                for_seconds=one.for_seconds,
                severity=one.severity.value,
                safety_critical=one.safety_critical,
            )
            for one in config.rules.rules
        ),
        measure_attempts=config.policy.safety.measure_attempts,
        destination=config.policy.sinks.destination,
    )


def _machines(config: Config) -> tuple[MachineRow, ...]:
    rows = []
    for station in sorted(config.stations.values(), key=lambda one: (one.line_id, one.seq)):
        for machine in station.machine_ids:
            rows.append(
                MachineRow(
                    machine_id=str(machine),
                    model=str(config.model_of(machine)),
                    station_id=str(station.station_id),
                    station_name=station.name,
                    line_id=str(station.line_id),
                )
            )
    return tuple(rows)


@router.get("/settings/{name}", response_class=PlainTextResponse)
def download(
    name: str,
    request: Request,
    account: Annotated[Account, Depends(requires(*_READERS, action="read_settings"))],
) -> PlainTextResponse:
    """One file as it is on disk, comments and all, for "download as YAML"."""
    if name not in FILES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"there is no settings file {name}")
    try:
        text = (_directory(request) / name).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"อ่านไฟล์ {name} ไม่ได้") from error
    return PlainTextResponse(
        text,
        media_type="application/yaml",
        headers={"content-disposition": f'attachment; filename="{name}"'},
    )
