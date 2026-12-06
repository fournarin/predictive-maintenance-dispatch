"""Write `fixtures/plants/body-shop-4-lines.yaml`, the scale fixture (PLAN section 7.2).

Four lines, 120 stations, 400 machines on the two robot models `rules.yaml`
knows, the same skills, shifts and photos as `config/plant.yaml`. It is a
fixture for tests and screenshots, never the demo: the demo keeps the real
config. Deterministic, so the committed file is what this script writes.

    uv run python scripts/make_scale_fixture.py
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

OUT = Path("fixtures/plants/body-shop-4-lines.yaml")
REAL = Path("config/plant.yaml")

# (line id, takt seconds, stations, machines on the line): 120 stations and 400 machines.
LINES = (
    ("body-a", 60.0, 32, 104),
    ("body-b", 60.0, 32, 104),
    ("paint-c", 90.0, 20, 62),
    ("final-d", 72.0, 36, 130),
)
MODELS = ("R-2000iC", "M-710iC")


def build() -> dict[str, Any]:
    real = yaml.safe_load(REAL.read_text(encoding="utf-8"))
    lines = []
    number = 0
    for line_id, takt, stations, machines in LINES:
        per = [
            machines // stations + (1 if index < machines % stations else 0)
            for index in range(stations)
        ]
        rows = []
        for index, count in enumerate(per):
            seq = index + 1
            ids = []
            for _ in range(count):
                number += 1
                ids.append(
                    {"machine_id": f"MC-{number:04d}", "model": MODELS[number % len(MODELS)]}
                )
            rows.append(
                {
                    "station_id": f"{line_id}-{seq:02d}",
                    "seq": seq,
                    "name": f"สถานี {seq} สาย {line_id}",
                    # Buffers vary so the drawn gaps are not all one width (ADR-021).
                    "buffer_units": (seq * 7) % 21,
                    "bottleneck_multiplier": 2.0 if seq % 11 == 0 else 1.0,
                    "machines": ids,
                }
            )
        lines.append({"line_id": line_id, "takt_seconds": takt, "stations": rows})
    return {
        "version": real["version"],
        "timezone": real["timezone"],
        "lines": lines,
        "skills": real["skills"],
        "skill_names": real["skill_names"],
        "shifts": real["shifts"],
        "pm_tasks": [],
        "model_photos": real.get("model_photos", {}),
    }


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    header = (
        "# The scale fixture (PLAN section 7.2): 4 lines, 120 stations, 400 machines.\n"
        "# Written by scripts/make_scale_fixture.py; regenerate rather than edit.\n"
        "# Tests and screenshots only - the demo keeps config/plant.yaml.\n"
    )
    OUT.write_text(
        header + yaml.safe_dump(build(), allow_unicode=True, sort_keys=False), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
