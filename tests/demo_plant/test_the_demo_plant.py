"""The demo plant shows the shipped system on a bigger floor, and measures nothing (ADR-156)."""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from pathlib import Path

import yaml

from fixtures.corpus.pages import MANUALS
from fixtures.demo_plant.days import STAGED
from fixtures.demo_plant.people import CREWS, EVERYONE
from fixtures.demo_plant.playbooks import procedures, waiting_for_review
from pdm.contracts import DocumentId, MachineId
from pdm.platform.config import load_config
from pdm.signals.demo import DEMO_CHANNELS, METRICS, Channel, DemoPlantFeed, sample, value_at

SHIPPED = Path("config")
DEMO = Path("fixtures/plants/demo-body-shop")
PLANT = load_config(DEMO)
NOW = datetime(2026, 12, 1, 3, 0, tzinfo=UTC)


class TestTheSettingsAreTheShippedOnes:
    def test_only_the_floor_differs(self) -> None:
        """So a screen showing the demo is showing what an installation would do."""
        assert (DEMO / "policy.yaml").read_bytes() == (SHIPPED / "policy.yaml").read_bytes()

    def test_its_rules_are_the_shipped_ones_with_who_goes(self) -> None:
        """Which trade goes to a signal is each plant's own to say (ADR-162)."""
        demo, shipped = (
            yaml.safe_load((one / "rules.yaml").read_text(encoding="utf-8"))
            for one in (DEMO, SHIPPED)
        )
        assert [rule.pop("skill", None) for rule in demo["rules"]].count("electrical") == 1
        assert demo == shipped

    def test_nothing_that_measures_reads_it(self) -> None:
        """Every figure in docs/results/ comes from the small plant and its scenario."""
        allowed = {"seed_demo_plant.py", "rehearse.py"}
        for script in Path("scripts").glob("*.py"):
            if script.name in allowed:
                continue
            text = script.read_text(encoding="utf-8")
            assert "demo_plant" not in text and "demo-body-shop" not in text, script
            assert "signals.demo" not in text, script


class TestTheSensors:
    def test_every_channel_is_on_a_machine_and_watched_by_a_rule(self) -> None:
        machines = {m for one in PLANT.stations.values() for m in one.machine_ids}
        for channel in DEMO_CHANNELS:
            assert channel.machine_id in machines
            model = PLANT.model_of(channel.machine_id)
            assert any(
                rule.metric_name == channel.metric_name and rule.machine_model == model
                for rule in PLANT.rules.rules
            ), channel

    def test_a_channel_crosses_its_rule_s_threshold_when_it_says(self) -> None:
        rules = {rule.rule_id: rule for rule in PLANT.rules.rules}
        for channel in DEMO_CHANNELS:
            if channel.crosses_after is None:
                continue
            metric = METRICS[channel.metric_name]
            rule = rules[metric.rule_id]
            later = value_at(channel, channel.crosses_after + timedelta(minutes=5))
            before = value_at(channel, channel.crosses_after - timedelta(minutes=5))
            sign = 1 if rule.comparison == "above" else -1
            assert (later - rule.threshold) * sign > 0 > (before - rule.threshold) * sign or (
                metric.sudden and later < rule.threshold <= before
            ), channel

    def test_a_job_closed_on_the_machine_brings_the_reading_back(self) -> None:
        channel = Channel(MachineId("MC-102"), "motor_temp_c", timedelta(hours=90))
        tag = (channel.machine_id, METRICS["motor_temp_c"].rule_id)
        serviced = {tag: NOW - timedelta(hours=95)}
        feed = DemoPlantFeed(serviced=lambda: serviced, start=NOW)

        def reading(at: datetime) -> float:
            return next(
                one.value
                for one in feed.due(at)
                if one.machine_id == channel.machine_id and one.metric_name == channel.metric_name
            )

        assert reading(NOW) > 85
        serviced[tag] = NOW + timedelta(seconds=30)
        assert reading(NOW + timedelta(minutes=1)) < 65

    def test_the_same_minute_reads_the_same_after_a_restart(self) -> None:
        for channel in DEMO_CHANNELS[:5]:
            assert sample(channel, NOW, NOW - timedelta(days=1)) == sample(
                channel, NOW, NOW - timedelta(days=1)
            )


class TestTheStepsAreTheManuals:
    def test_every_step_is_a_sentence_of_the_page_it_cites(self) -> None:
        pages = {
            (str(manual.machine_model), page.number): _flat(page.body)
            for manual in MANUALS
            for page in manual.pages
        }
        ready = procedures(DocumentId("r"), DocumentId("m"))
        for one in (*ready, waiting_for_review(DocumentId("m"))):
            for step in one.steps:
                assert _flat(step.text).rstrip(".") in pages[(str(one.machine_model), step.page)], (
                    one.symptom_code,
                    step.text,
                )

    def test_every_approved_step_has_its_thai(self) -> None:
        for one in procedures(DocumentId("r"), DocumentId("m")):
            assert len(one.thai) == len(one.steps)
            assert len(one.tools_thai) == len(one.tools)


class TestThePeople:
    def test_each_shift_has_somebody_for_every_kind_of_work(self) -> None:
        for crew in CREWS:
            skills = {str(skill) for person in crew for skill in person.skills}
            assert {"robot_mechanical", "electrical", "robot_controls"} <= skills

    def test_nobody_appears_twice(self) -> None:
        assert len({person.user for person in EVERYONE}) == len(EVERYONE)


def test_what_the_demo_opens_on_is_on_channels_that_wear() -> None:
    wearing = {(str(one.machine_id), one.metric_name) for one in DEMO_CHANNELS if one.crosses_after}
    assert set(STAGED) <= wearing


def _flat(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()
