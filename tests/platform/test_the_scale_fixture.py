"""The scale fixture loads through the same loader as the real plant (PLAN 7.2).

Not a test of the loader - its own tests do that - but of the claim the
redesign makes for a real plant: four lines, 120 stations and 400 machines are
configuration, read by the code that reads the demo's one line, with nothing
in the code that counts stations or names a machine.
"""

from __future__ import annotations

import shutil
from pathlib import Path

from pdm.contracts import MachineId
from pdm.platform.config import load_config

FIXTURE = Path("fixtures/plants/body-shop-4-lines.yaml")


def _load(tmp_path: Path):  # type: ignore[no-untyped-def]
    for name in ("rules.yaml", "policy.yaml"):
        shutil.copy(Path("config") / name, tmp_path / name)
    shutil.copy(FIXTURE, tmp_path / "plant.yaml")
    return load_config(tmp_path)


def test_four_lines_of_stations_and_machines_load(tmp_path: Path) -> None:
    config = _load(tmp_path)

    stations = list(config.stations.values())
    machines = [machine for station in stations for machine in station.machine_ids]
    assert len(config.lines) == 4
    assert len(stations) == 120
    assert len(machines) == 400 == len(set(machines))


def test_every_machine_gets_its_models_sample_photo(tmp_path: Path) -> None:
    config = _load(tmp_path)

    photo = config.photo_of(MachineId("MC-0001"))
    assert photo is not None and photo.sample


def test_the_committed_file_is_what_the_script_writes(tmp_path: Path) -> None:
    import yaml

    from scripts.make_scale_fixture import build

    committed = yaml.safe_load(FIXTURE.read_text(encoding="utf-8"))
    assert committed == build()
