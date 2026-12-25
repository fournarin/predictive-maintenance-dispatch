"""How often a healthy machine is forecast to fail, by how long the fit must span (ADR-155).

Run by hand:

    PYTHONPATH=. uv run python scripts/measure_false_forecasts.py

The trend's gate is the slope's own interval (ADR-043): a slope that cannot be
told from noise gives an interval wider than the horizon and is refused. That
holds once the window is full. In the first minutes of a stream it does not: ten
readings a minute apart give a small, confident slope out of noise alone, and a
slope that size crosses most thresholds within the day. A stream starts whenever
`worker-runtime` does.

**What is measured.** Every channel of the demo scenario, held at its healthy
baseline with the noise and spikes the scenario gives it, is read for the first
two hours after a start. Any forecast on it is false. Each row is one candidate
for `triggers.trend.min_span_minutes`; the rest of `policy.yaml` is as shipped.

A binary door switch has no noise and cannot be forecast on, so it is left out.

**Write the output into `docs/results/false-forecasts.md` when it changes.**
"""

from __future__ import annotations

import sys
from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path

from pdm.platform.config import load_config
from pdm.signals import LINE_A_TWELVE_HOURS, Scenario, Steady, SyntheticSource
from pdm.triggers.trend import Window, crossing

SEEDS = tuple(range(40))
SPANS = (0, 15, 30, 45, 60, 90)
START = timedelta(hours=2)
OUT = Path("docs/results/false-forecasts.md")


def healthy() -> Scenario:
    """The demo scenario with every part staying as it was at hour zero."""
    return LINE_A_TWELVE_HOURS.model_copy(
        update={
            "name": "line-a-healthy",
            "duration": START,
            "channels": tuple(
                one.model_copy(update={"profile": Steady(baseline=one.profile.baseline)})
                for one in LINE_A_TWELVE_HOURS.channels
                if one.noise_sigma > 0
            ),
        }
    )


def minutes_until_false(seed: int) -> Iterator[tuple[str, list[bool]]]:
    """For each channel, whether each candidate span let a forecast through."""
    config = load_config(Path("config"))
    policy = config.policy.triggers.trend
    scenario = healthy()
    windows = Window(timedelta(minutes=policy.window_minutes))
    fired = {one.metric_name: [False] * len(SPANS) for one in scenario.channels}
    for signal in SyntheticSource(scenario, seed=seed).stream():
        readings = windows.add(signal)
        rules = [
            rule
            for rule in config.rules.rules
            if rule.metric_name == signal.metric_name
            and rule.machine_model == config.model_of(signal.machine_id)
        ]
        for rule in rules:
            for index, span in enumerate(SPANS):
                if fired[signal.metric_name][index]:
                    continue
                fired[signal.metric_name][index] = (
                    crossing(
                        readings,
                        threshold=rule.threshold,
                        comparison=rule.comparison,
                        now=signal.timestamp,
                        horizon=timedelta(hours=policy.max_horizon_hours),
                        min_samples=policy.min_samples,
                        min_span=timedelta(minutes=span),
                    )
                    is not None
                )
    yield from fired.items()


def main() -> int:
    totals: dict[str, list[int]] = {}
    for seed in SEEDS:
        for metric, fired in minutes_until_false(seed):
            row = totals.setdefault(metric, [0] * len(SPANS))
            for index, one in enumerate(fired):
                row[index] += one
    lines = [
        "# Forecasts on healthy machines after a start",
        "",
        "Written by `scripts/measure_false_forecasts.py`",
        "([ADR-155](../adr/0155-a-forecast-needs-ninety-minutes-of-readings.md)). Each cell is the",
        f"share of {len(SEEDS)} starts in which a channel that never drifts was forecast to",
        f"cross its threshold within the first {START.total_seconds() / 3600:.0f} hours. Synthetic",
        "noise, as the demo scenario sets it; a plant's sensors may be better or worse.",
        "",
        "| Channel | " + " | ".join(f"{span} min" for span in SPANS) + " |",
        "|---|" + "---:|" * len(SPANS),
    ]
    for metric, row in totals.items():
        cells = " | ".join(f"{count / len(SEEDS):.0%}" for count in row)
        lines.append(f"| `{metric}` | {cells} |")
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
