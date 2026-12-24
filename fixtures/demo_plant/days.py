"""Three weeks of the demo plant, worked by the real services on a moving clock (ADR-156).

Nothing here writes a row a screen reads. A finding is raised through the trigger
loop, a ticket is issued from it, a round proposes a technician, a shift lead
answers and a technician walks the steps - each through the same function the API
and the workers call, on a `SimulatedClock`. So the counts on every screen agree
because the system made them, not because a script typed matching numbers.

What is invented is only what people and machines did: which channel wears out
when, who reported what, how long a repair took and how it ended. It is drawn
from one seeded generator, so the same start gives the same three weeks.

Two halves on one clock:

  the weeks before   crossings are placed where the feed's own curves put them,
                     without generating their readings: three weeks of forty
                     machines at a reading a minute is two million rows that the
                     system would throw away (`history.keep_hours`)
  the last 26 hours  the readings are generated and the trigger loop decides, so
                     the machine page's chart, the forecasts and the tickets are
                     one story, over all three shifts
"""

from __future__ import annotations

import heapq
import itertools
import math
import random
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any, NamedTuple

from psycopg import Connection

from fixtures.demo_plant.people import CREWS, DESK, Person
from pdm.contracts import (
    Assignee,
    AssigneeRole,
    BlockedReason,
    ComponentLabel,
    FieldKind,
    Finding,
    FindingKind,
    FindingRef,
    LockState,
    MachineId,
    PlaybookStep,
    Role,
    Severity,
    ShiftAssignment,
    ShiftId,
    ShiftWindow,
    SymptomCode,
    WorkOrder,
    WorkOrderOrigin,
    WorkOutcome,
    shift_at,
)
from pdm.dispatch import repo as dispatch_repo
from pdm.dispatch.service import Confirmations, DispatchRounds, NoProposal
from pdm.platform.clock import SimulatedClock
from pdm.platform.config import Config
from pdm.platform.config.schema import RuleConfig
from pdm.signals.demo import DEMO_CHANNELS, METRICS, Channel, DemoPlantFeed, value_at
from pdm.triggers import Triggers
from pdm.triggers import repo as findings
from pdm.triggers.domain import trend_rule_id
from pdm.work import WorkOrders, locks
from pdm.work import repo as work_repo
from pdm.work.repo import PmTaskDefinition
from pdm.work.service import AlreadyOpen
from pdm.workers.runtime.demo import last_serviced
from pdm.workers.runtime.handlers import TriggerLoop

WEEKS = timedelta(days=21)
LIVE = timedelta(hours=26)
# The loop's own step while the readings are generated: the round's cadence. The
# worker reads once a minute; a third of that is as good a chart and a third of the wait.
TICK = timedelta(minutes=5)
READING = timedelta(minutes=3)
ROUND = timedelta(minutes=5)
# The lead stops answering this long before the demo opens, so proposals are
# waiting on the board. Inside `dispatch.proposal_expires_minutes` (30).
LEAD_STOPS = timedelta(minutes=21)

LEAD, ENGINEER = DESK[0].user, DESK[1].user
OPERATORS = tuple(person for person in DESK if person.role is Role.OPERATOR)
MINUTE = timedelta(minutes=1)

# How long into a drift the trend says so, on this feed's noise and the shipped
# `triggers.trend` settings: the median of 30 runs a channel. Used only to aim the
# staged forecasts below; the trigger loop decides when they really come.
SEEN_AFTER = {
    "motor_temp_c": 45 * MINUTE,
    "servo_current_a": 39 * MINUTE,
    "fan_rpm": 51 * MINUTE,
    "cycle_time_s": 54 * MINUTE,
    "interlock_closed": 0 * MINUTE,
}


class Staged(NamedTuple):
    """One job the demo opens on, so that the first screen has a decision to make."""

    # Minutes before now that the forecast comes, or that a sudden fault happens.
    minutes_ago: float
    # The step the technician is standing at when the demo opens, for a job that
    # was accepted in time to be under way.
    at_step: int | None = None


# Everything else on the board falls where the simulation puts it.
STAGED: dict[tuple[str, str], Staged] = {
    # Under way: one regreasing an axis, one measuring a belt, one about to put a
    # lock on the breaker.
    ("MC-104", "servo_current_a"): Staged(58, at_step=7),
    ("MC-214", "motor_temp_c"): Staged(46, at_step=6),
    ("MC-305", "fan_rpm"): Staged(37, at_step=2),
    # Waiting for the lead: a door switch at the station with no buffer after it,
    # and a motor heating up next to it.
    ("MC-208", "interlock_closed"): Staged(14),
    ("MC-207", "motor_temp_c"): Staged(17),
}
# The report the lead looked at and set aside in the last hour.
PUT_OFF = MachineId("MC-303")


class Report(NamedTuple):
    """Something an operator saw, and on which robot model it makes sense."""

    text: str
    severity: Severity
    model: str | None = None


REPORTS: tuple[Report, ...] = (
    Report("น้ำมันซึมที่ข้อต่อแกน 3 มีคราบบนพื้นใต้หุ่นยนต์", Severity.MEDIUM),
    Report("สายลมที่หัวจับรั่ว มีเสียงฟู่ตลอด", Severity.LOW, "M-710iC"),
    Report("เสียงดังผิดปกติที่ข้อต่อแกน 2 ตอนยกขึ้น", Severity.MEDIUM),
    Report("หัวเชื่อมกระเด็นมากกว่าปกติ ทำความสะอาดแล้วไม่หาย", Severity.LOW, "R-2000iC"),
    Report("สายไฟที่แขนหุ่นยนต์เสียดสีจนเปลือกถลอก", Severity.HIGH),
    Report("หัวจับปล่อยชิ้นงานช้า ต้องกดรีเซ็ตทุกสิบคัน", Severity.MEDIUM, "M-710iC"),
    Report("ฝาครอบสายเคเบิลหลวม สั่นเวลาเดินเครื่อง", Severity.LOW),
    Report("น้ำหล่อเย็นหยดที่หัวเชื่อม พื้นลื่น", Severity.HIGH, "R-2000iC"),
    Report("เซนเซอร์จับชิ้นงานอ่านพลาดเป็นช่วง ๆ", Severity.MEDIUM, "M-710iC"),
    Report("ไฟเตือนที่ตู้ควบคุมกะพริบ แต่เครื่องยังเดิน", Severity.MEDIUM),
)

# Only true of a job that had steps to follow.
WITH_STEPS = "ทำตามขั้นตอนครบ เดินทดสอบแล้วปกติ"
# What a technician writes when closing, by outcome. Said about the job, not the system.
NOTES: dict[WorkOutcome, tuple[str, ...]] = {
    WorkOutcome.FIXED: (
        WITH_STEPS,
        "เปลี่ยนอะไหล่แล้ว ค่ากลับมาปกติ",
        "ตั้งใหม่แล้ว ฝากกะหน้าดูค่าอีกรอบ",
        "ทำความสะอาดแล้วหาย ฝุ่นเยอะกว่าที่คิด",
        "",
        "",
    ),
    WorkOutcome.TEMPORARY_FIX: (
        "แก้ชั่วคราวให้เดินต่อได้ ต้องนัดเปลี่ยนอะไหล่ช่วงหยุดสาย",
        "รัดไว้ก่อน ของจริงต้องเปลี่ยนทั้งเส้น",
    ),
    WorkOutcome.NO_PROBLEM_FOUND: (
        "ไปดูแล้วค่าปกติ ไม่พบอะไรผิด น่าจะเป็นที่เซนเซอร์",
        "ตรวจแล้วไม่พบปัญหา เครื่องเดินปกติ",
    ),
    WorkOutcome.NOT_FIXED: ("ยังไม่มีอะไหล่ในคลัง ต้องรอของ",),
}

# Left on a job that is still open, for whoever comes to it next.
COMMENTS = (
    "โบลต์ตัวในขันยาก ใช้ด้ามต่อยาวจะง่ายกว่า",
    "ฝากดูสายไฟข้างฝาครอบด้วย เริ่มแข็งแล้ว",
    "พื้นตรงนี้มีน้ำมัน ระวังลื่น",
)

SET_ASIDE = ("รอหยุดสายตอนพัก ค่อยเข้าไปดู", "รอคุยกับวิศวกรก่อน", "ช่างติดงานด่วนกว่า รอรอบหน้า")


class _Worker:
    """One technician's afternoon: what they hold and what they are doing."""

    def __init__(self, person: Person, crew: int) -> None:
        self.user, self.skills, self.crew = person.user, person.skills, crew
        self.queue: list[str] = []
        self.doing: str | None = None


class PlantDays:
    """The simulation. `run()` leaves the database at `now`, mid-shift."""

    def __init__(
        self,
        conn: Connection[Any],
        config: Config,
        now: datetime,
        *,
        weeks: timedelta = WEEKS,
        live: timedelta = LIVE,
        seed: int = 1,
    ) -> None:
        self.conn, self.config, self.now = conn, config, now
        self.rng = random.Random(seed)
        self.first_shift, self.pace = self._shift_to_open_on()
        # (machine) -> when the repair before a staged fault really ends.
        self.finishes_at: dict[MachineId, datetime] = {}
        self.started = now - weeks
        self.live_from = now - live
        self.clock = SimulatedClock(self.started)
        fallback = {str(m): dict(rows) for m, rows in config.policy.fallback_minutes.items()}
        self.orders = WorkOrders(
            self.clock,
            fallback_minutes=fallback,
            wording=config.wording(),
            restore_checks=[one.key for one in config.policy.safety.restore_checks],
            trades=config.trades(),
        )
        self.rounds = DispatchRounds(self.clock, config)
        self.answers = Confirmations(self.clock)
        self.workers = {
            person.user: _Worker(person, index)
            for index, crew in enumerate(CREWS)
            for person in crew
        }
        self._heap: list[tuple[datetime, int, Callable[[], None]]] = []
        self._order = itertools.count()
        self._round_booked = False
        self._crew_of_shift = self._which_crew_works_when()
        self.loop = TriggerLoop(
            triggers=_triggers(config, self.clock),
            orders=self.orders,
            config=config,
            clock=self.clock,
            feed=DemoPlantFeed(
                serviced=lambda: last_serviced(conn), start=self.live_from, every=READING
            ),
        )

    # ── time ──────────────────────────────────────────────────────────────

    def at(self, when: datetime, what: Callable[[], None]) -> None:
        heapq.heappush(self._heap, (max(when, self.clock.now()), next(self._order), what))

    def after(self, low: float, high: float, what: Callable[[], None]) -> None:
        self.at(self.clock.now() + self.rng.uniform(low, high) * MINUTE, what)

    def run(self) -> None:
        self._roster()
        self._pm_history()
        self._weeks_before()
        self._reports()
        self._last_hour()
        for window in self._windows(self.started, self.now):
            self.at(window.ends_at, lambda ended=window: self._shift_ends(ended))  # type: ignore[misc]
        self.at(self.live_from, self._tick)
        # A switch is answered at the reading that shows it, as the worker does once a
        # minute; five minutes later the warning and its job would tell two times.
        for (_, metric), staged in STAGED.items():
            if METRICS[metric].sudden:
                came = self.now - staged.minutes_ago * self.pace * MINUTE - self.live_from
                self.at(self.live_from + math.ceil(came / READING) * READING, self._read)
        while self._heap and self._heap[0][0] <= self.now:
            when, _, what = heapq.heappop(self._heap)
            self.clock.advance_to(when)
            what()
        self.clock.advance_to(self.now)

    # ── who is here ───────────────────────────────────────────────────────

    def _windows(self, start: datetime, end: datetime) -> list[ShiftWindow]:
        found: list[ShiftWindow] = []
        when = start
        while when <= end:
            window = shift_at(self.config.shifts.values(), when, self.config.timezone)
            if window is not None and (not found or window.starts_at != found[-1].starts_at):
                found.append(window)
            when += timedelta(hours=1)
        return found

    def _shift_to_open_on(self) -> tuple[ShiftId | None, float]:
        """Whose shift the staged last stretch belongs to, and how much to squeeze it.

        A demo opened an hour into a shift has the same jobs under way, closer
        together. Opened in a shift's first three quarters of an hour, the crew with
        jobs under way is the one before it, finishing on overtime as a real one does.
        """
        shifts = self.config.shifts.values()
        window = shift_at(shifts, self.now, self.config.timezone)
        if window is None:
            return None, 1.0
        into = self.now - window.starts_at
        if into >= timedelta(minutes=48):
            return window.shift_id, min(1.0, into / timedelta(minutes=95))
        before = shift_at(shifts, window.starts_at - MINUTE, self.config.timezone)
        return (before.shift_id if before else window.shift_id), 1.0

    def _which_crew_works_when(self) -> dict[ShiftId, int]:
        """Crew 0 on the shift the demo opens on, the others on the next two."""
        order = list(self.config.shifts)
        first = order.index(self.first_shift) if self.first_shift is not None else 0
        return {order[(first + n) % len(order)]: n for n in range(len(order))}

    def _roster(self) -> None:
        """Three weeks back and two weeks on, so a demo left up has a crew tomorrow."""
        for window in self._windows(self.started, self.now + timedelta(days=14)):
            for person in CREWS[self._crew_of_shift[window.shift_id]]:
                dispatch_repo.assign_to_shift(
                    self.conn,
                    ShiftAssignment(
                        shift_id=window.shift_id,
                        on_date=window.on_date,
                        technician=person.user,
                        # The simulator's own figure, for the reason
                        # seed_demo_roster.py gives (ADR-078 section 4).
                        available_minutes=480,
                    ),
                )

    def _on_shift(self, worker: _Worker) -> bool:
        window = shift_at(self.config.shifts.values(), self.clock.now(), self.config.timezone)
        return window is not None and self._crew_of_shift[window.shift_id] == worker.crew

    # ── what goes wrong ───────────────────────────────────────────────────

    def _pm_history(self) -> None:
        """When each PM task was last done. Invented, as `seed_demo_roster.py`'s is."""
        definitions = [
            PmTaskDefinition(
                pm_task_ref=task.pm_task_ref,
                machine_id=task.machine_id,
                symptom_code=task.symptom_code,
                interval=timedelta(hours=task.interval_hours),
            )
            for task in self.config.pm_tasks
        ]
        work_repo.register_pm_tasks(self.conn, definitions, now=self.started)
        for index, one in enumerate(definitions):
            # Spread evenly over each task's own interval: a plant that keeps up,
            # with a filter falling due every couple of days.
            share = ((index * 7) % len(definitions) + 0.5) / len(definitions)
            work_repo.record_pm_done(
                self.conn, one.pm_task_ref, at=self.started - one.interval * (1 - share)
            )

    def _weeks_before(self) -> None:
        """Each wearing channel's crossings, back from the one the live hours will meet."""
        for channel in DEMO_CHANNELS:
            if channel.crosses_after is None:
                continue
            service = self._next_crossing(channel) - channel.crosses_after
            while service > self.started + timedelta(hours=6):
                # The repair that ended at `service` was for a crossing a while before.
                raised = service - self.rng.uniform(50, 170) * MINUTE
                if self._staged(channel) and channel.machine_id not in self.finishes_at:
                    # The staged fault counts from this repair, so it ends on the dot.
                    raised = service - timedelta(hours=4)
                    self.finishes_at[channel.machine_id] = service
                self.at(raised, lambda c=channel: self._crossed(c))  # type: ignore[misc]
                service = raised - channel.crosses_after

    def _next_crossing(self, channel: Channel) -> datetime:
        """The first crossing after the live hours begin."""
        assert channel.crosses_after is not None
        sudden = METRICS[channel.metric_name].sudden
        staged = self._staged(channel)
        if staged is not None:
            when = self.now - staged.minutes_ago * self.pace * MINUTE
            return when if sudden else when - SEEN_AFTER[channel.metric_name] + channel.warning
        when = self.live_from + channel.crosses_after * self.rng.uniform(0.05, 1.0)
        # The last hour and a half is the staged part. What would have come up in it
        # by chance, or just before and still hold somebody, comes up earlier instead.
        seen = when if sudden else when - channel.warning + SEEN_AFTER[channel.metric_name]
        # A repair can end two hours before it was due to, and the next fault with it.
        if timedelta(hours=-2) <= self.now - seen < timedelta(hours=3):
            when -= timedelta(hours=5, minutes=30)
        return when

    def _staged(self, channel: Channel) -> Staged | None:
        return STAGED.get((str(channel.machine_id), channel.metric_name))

    def _crossed(self, channel: Channel) -> None:
        """A crossing in the weeks before, written the way the loop would have."""
        rule = self._rule(channel)
        # What the trend can see is mostly dealt with before it fails.
        span = timedelta(minutes=self.config.policy.triggers.trend.min_span_minutes)
        seen = not METRICS[channel.metric_name].sudden and channel.warning > span
        forecast = seen and self.rng.random() < 0.85
        ahead = channel.warning - SEEN_AFTER[channel.metric_name]
        now = self.clock.now()
        assert channel.crosses_after is not None
        worn = channel.crosses_after + (-ahead if forecast else 5 * MINUTE)
        finding = Finding(
            machine_id=channel.machine_id,
            component=ComponentLabel(rule.component),
            symptom_code=SymptomCode(rule.symptom_code),
            severity=Severity(rule.severity),
            rule_id=trend_rule_id(rule) if forecast else rule.rule_id,
            detected_at=now,
            evidence={
                "value": round(value_at(channel, worn), 1),
                "threshold": rule.threshold,
                "comparison": rule.comparison,
                "metric_name": rule.metric_name,
                "measured_at": now.isoformat(),
            },
            kind=FindingKind.PREDICTED if forecast else FindingKind.DETECTED,
            eta=now + ahead if forecast else None,
            eta_confidence=ahead * 0.2 if forecast else None,
        )
        ref = findings.raise_finding(self.conn, finding)
        self.orders.from_finding(
            self.conn,
            finding,
            finding_ref=ref,
            machine_model=self.config.model_of(channel.machine_id),
        )
        self._book_a_round()

    def _rule(self, channel: Channel) -> RuleConfig:
        rule_id = METRICS[channel.metric_name].rule_id
        return next(rule for rule in self.config.rules.rules if rule.rule_id == rule_id)

    def _reports(self) -> None:
        """What operators see and sensors do not: about thirteen a day."""
        when = self.started
        while (when := when + self.rng.expovariate(1 / 110) * MINUTE) < self.now - timedelta(
            hours=2
        ):
            report = self.rng.choice(REPORTS)
            machines = [
                machine
                for station in self.config.stations.values()
                for machine in station.machine_ids
                if report.model in (None, str(self.config.model_of(machine)))
            ]
            machine = self.rng.choice(machines)
            self.at(when, lambda m=machine, r=report: self._reported(m, r))  # type: ignore[misc]
            # A plant with a PM schedule scans it; every few hours is enough here.
            self.at(when, self._pm_scan)

    def _last_hour(self) -> None:
        """What came in just before the demo opens, on different lines and stations."""
        for minutes, machine, index in ((47, "MC-303", 3), (17, "MC-218", 8), (11, "MC-106", 0)):
            self.at(
                self.now - minutes * self.pace * MINUTE,
                lambda m=machine, i=index: self._reported(MachineId(m), REPORTS[i]),  # type: ignore[misc]
            )

    def _reported(self, machine: MachineId, report: Report) -> None:
        person = self.rng.choice(OPERATORS)

        def issue(distinct_from: tuple[str, ...] = ()) -> None:
            self.orders.from_report(
                self.conn,
                machine_id=machine,
                machine_model=self.config.model_of(machine),
                severity=report.severity,
                reported_by=person.user,
                reporter_name=person.name,
                description=report.text,
                distinct_from=distinct_from,
            )

        try:
            issue()
        except AlreadyOpen as open_:
            if self.rng.random() < 0.5:
                return  # It was the same thing after all.
            issue(tuple(open_.open_refs))
        self._book_a_round()

    def _pm_scan(self) -> None:
        if self.orders.issue_due_pm(self.conn, machine_model=self.config.model_of).issued:
            self._book_a_round()

    # ── the system's own clockwork ────────────────────────────────────────

    def _tick(self) -> None:
        """The live hours: read, decide, and run a round, every five minutes."""
        self._read()
        self._pm_scan()
        self._round()
        if self.clock.now() + TICK <= self.now:
            self.at(self.clock.now() + TICK, self._tick)

    def _read(self) -> None:
        for ref in self.loop.tick(self.conn).cancelled:
            self._drop(ref)

    def _book_a_round(self) -> None:
        """Before the live hours a round runs only when something changed for it."""
        if self._round_booked or self.clock.now() >= self.live_from:
            return
        self._round_booked = True
        self.after(1, ROUND / MINUTE, self._round)

    def _round(self) -> None:
        self._round_booked = False
        report = self.rounds.run(self.conn)
        for ref in report.proposed:
            quick = self._last_stretch()
            when = self.clock.now() + self.rng.uniform(2, 4 if quick else 11) * MINUTE
            if when <= self.now - LEAD_STOPS * self.pace:
                self.at(when, lambda r=ref: self._answer(r))  # type: ignore[misc]
        if report.expired and self.clock.now() < self.live_from:
            self._book_a_round()
        # Findings whose jobs are all closed are over (ADR-119); the live loop does
        # this in its own tick.
        if self.clock.now() < self.live_from:
            live = findings.live_refs(self.conn)
            for finding in work_repo.finished_finding_refs(self.conn, live):
                findings.resolve(self.conn, FindingRef(finding), now=self.clock.now())

    # ── people ────────────────────────────────────────────────────────────

    def _answer(self, ref: str) -> None:
        """The shift lead: nearly always yes, sometimes somebody else, now and then not now."""
        proposal = dispatch_repo.pending_proposal(self.conn, ref)
        if proposal is None:
            return
        order = work_repo.get(self.conn, ref)
        assert order is not None
        draw = self.rng.random()
        if self._last_stretch() and any(order.machine_id == machine for machine, _ in STAGED):
            # The jobs the demo opens on are taken, by somebody with their hands free.
            draw = 0.5 if self.workers[proposal.assignees[0].user].doing is None else 1.0
        low = order.severity in (Severity.LOW, Severity.MEDIUM)
        put_off = order.machine_id == PUT_OFF and self._last_stretch()
        if (draw < 0.05 and low) or put_off:
            self.answers.reject(
                self.conn,
                ref,
                by=LEAD,
                role=Role.SUPERVISOR,
                reason=SET_ASIDE[0] if put_off else self.rng.choice(SET_ASIDE),
            )
            return
        crew: tuple[Assignee, ...] = ()
        who = proposal.assignees[0].user
        if not self._on_shift(self.workers[who]):
            return  # Proposed as their shift ended; it lapses and is proposed again.
        if draw > 0.93:
            others = [
                worker.user
                for worker in self.workers.values()
                if self._on_shift(worker)
                and worker.user != who
                and worker.doing is None
                and self._can(worker, order)
            ]
            if others:
                who = self.rng.choice(others)
                crew = (Assignee(user=who, role=AssigneeRole.PRIMARY),)
        try:
            self.answers.confirm(self.conn, ref, by=LEAD, role=Role.SUPERVISOR, crew=crew)
        except NoProposal:
            return
        self.workers[who].queue.append(ref)
        self._next_job(self.workers[who])

    def _can(self, worker: _Worker, order: WorkOrder) -> bool:
        return order.required_skill is None or order.required_skill in worker.skills

    def _next_job(self, worker: _Worker) -> None:
        if worker.doing is not None or not worker.queue or not self._on_shift(worker):
            return
        mine = [ref for ref, _ in work_repo.assigned_to(self.conn, worker.user)]
        worker.queue = [ref for ref in mine if ref in worker.queue]
        if not worker.queue:
            return
        # In the order the system put them, which is the order the phone shows.
        ref = worker.queue.pop(0)
        worker.doing = ref
        self.after(2, 7, lambda: self._start(worker, ref))

    def _start(self, worker: _Worker, ref: str) -> None:
        order = work_repo.get(self.conn, ref)
        if order is None or all(one.user != worker.user for one in order.assignees):
            worker.doing = None
            self._next_job(worker)
            return
        self.orders.start(self.conn, ref, user=worker.user)
        # How long it really took against the estimate: usually near it, with a tail.
        minutes = order.estimated_minutes * math.exp(self.rng.gauss(-0.05, 0.28))
        steps = order.playbook_snapshot
        if not steps:
            self.after(minutes, minutes + 1, lambda: self._finish(worker, ref))
            return
        self._walk(worker, ref, steps, 1, minutes / len(steps))

    def _walk(
        self, worker: _Worker, ref: str, steps: tuple[PlaybookStep, ...], number: int, pace: float
    ) -> None:
        """One step: reach it, do what it asks, and go on when it lets go."""
        if number > len(steps):
            self._finish(worker, ref)
            return
        step = steps[number - 1]
        self.orders.reach_step(self.conn, ref, user=worker.user, step=number)
        if self._stands_here(ref, number):
            return
        needed = locks.still_needed(
            step,
            number,
            locks.confirmations(self.conn, ref),
            now=self.clock.now(),
            user=worker.user,
            locks_on=locks.open_locks(self.conn, work_order_ref=ref),
            checks=self.orders.restore_checks,
        )
        for point, item in needed:
            if item == locks.WAIT_STARTED:
                continue
            self.orders.confirm(
                self.conn,
                ref,
                user=worker.user,
                step=number,
                point_id=point,
                item=item,
                lock_no=f"L-{100 + int(str(worker.user).split('-')[1])}"
                if item == "locked"
                else None,
            )
        self._measure(worker, ref, step, number)
        if number > 4 and self.rng.random() < 0.02:
            self.orders.comment(self.conn, ref, user=worker.user, text=self.rng.choice(COMMENTS))
        spent = max(self.rng.uniform(0.6, 1.4) * pace, (step.wait_minutes or 0) + 0.5)
        self.after(spent, spent, lambda: self._walk(worker, ref, steps, number + 1, pace))

    def _last_stretch(self) -> bool:
        """The hour and a half before the demo opens, which is the staged part."""
        return self.now - self.clock.now() < timedelta(minutes=90)

    def _stands_here(self, ref: str, number: int) -> bool:
        """Whether this is where the demo opens on this job: reached, nothing done yet."""
        order = work_repo.get(self.conn, ref)
        assert order is not None
        return self._last_stretch() and any(
            machine == order.machine_id and staged.at_step == number
            for (machine, _), staged in STAGED.items()
        )

    def _measure(self, worker: _Worker, ref: str, step: PlaybookStep, number: int) -> None:
        if step.field is None or step.field.kind is FieldKind.CHECKBOX:
            return
        if step.field.kind is FieldKind.PASS_FAIL:
            self.orders.record_reading(self.conn, ref, user=worker.user, step=number, passed=True)
            return
        assert step.field.min is not None and step.field.max is not None
        # A slack belt is why the job exists more often than not.
        slack = self.rng.uniform(step.field.max + 0.5, step.field.max + 3)
        inside = self.rng.uniform(step.field.min, step.field.max)
        value = round(slack if self.rng.random() < 0.7 else inside, 1)
        self.orders.record_reading(self.conn, ref, user=worker.user, step=number, value=value)

    def _finish(self, worker: _Worker, ref: str) -> None:
        order = work_repo.get(self.conn, ref)
        assert order is not None
        outcome = self._outcome(order)
        until = self.finishes_at.get(order.machine_id)
        if until is not None and until - self.clock.now() < timedelta(hours=4):
            if self.clock.now() < until:
                self.at(until, lambda: self._finish(worker, ref))
                return
            outcome = WorkOutcome.FIXED
            del self.finishes_at[order.machine_id]
        waited = 0
        why: tuple[BlockedReason, ...] = ()
        if self.rng.random() < 0.12:
            waited, why = self.rng.randint(4, 12), (BlockedReason.WAITING_LINE_STOP,)
        self.orders.close(
            self.conn,
            ref,
            user=worker.user,
            outcome=outcome,
            blocked_minutes=waited,
            blocked_reason=why,
            technician_feedback=self._note(order, outcome) or None,
            lock_state=self._lock_state(order, ref),
        )
        worker.doing = None
        self._next_job(worker)

    def _note(self, order: WorkOrder, outcome: WorkOutcome) -> str:
        said = self.rng.choice(NOTES[outcome])
        return said if said != WITH_STEPS or order.playbook_snapshot else "แก้แล้ว เดินทดสอบแล้วปกติ"

    def _lock_state(self, order: WorkOrder, ref: str) -> LockState | None:
        if not order.playbook_snapshot:
            return LockState.NOT_ISOLATED
        elsewhere = locks.open_locks(self.conn, machine_id=order.machine_id)
        return LockState.RELEASED_MACHINE_LOCKED if elsewhere else LockState.RELEASED

    def _outcome(self, order: WorkOrder) -> WorkOutcome:
        if order.origin is WorkOrderOrigin.SCHEDULED:
            return WorkOutcome.FIXED
        return self.rng.choices(
            (
                WorkOutcome.FIXED,
                WorkOutcome.TEMPORARY_FIX,
                WorkOutcome.NO_PROBLEM_FOUND,
                WorkOutcome.NOT_FIXED,
            ),
            # A procedure followed to its end mostly holds; a report with no steps less so.
            weights=(88, 6, 6, 0) if order.playbook_snapshot else (66, 14, 14, 6),
        )[0]

    def _drop(self, ref: str) -> None:
        for worker in self.workers.values():
            if ref in worker.queue:
                worker.queue.remove(ref)

    def _shift_ends(self, window: ShiftWindow) -> None:
        """Jobs nobody has started go back; one already begun is finished on overtime."""
        for person in CREWS[self._crew_of_shift[window.shift_id]]:
            worker = self.workers[person.user]
            worker.queue.clear()
            for ref, _ in work_repo.assigned_to(self.conn, worker.user):
                if ref == worker.doing:
                    continue
                self.orders.hand_over(
                    self.conn,
                    ref,
                    user=worker.user,
                    note="ยังไม่ได้เริ่ม หมดกะก่อน ฝากกะถัดไป",
                )
        self._book_a_round()


def _triggers(config: Config, clock: SimulatedClock) -> Triggers:
    """The rule engine as `worker-runtime` builds it, on the simulation's clock."""
    policy = config.policy.triggers
    return Triggers(
        clock,
        config.rules.rules,
        cooldown=timedelta(minutes=policy.cooldown_minutes),
        eta_grace=timedelta(minutes=policy.eta_grace_minutes),
        model_of=config.model_of,
        trend_window=timedelta(minutes=policy.trend.window_minutes),
        trend_min_samples=policy.trend.min_samples,
        trend_min_span=timedelta(minutes=policy.trend.min_span_minutes),
        trend_eta_error=[
            (band.ahead_below_hours, band.fraction) for band in policy.trend.eta_error
        ],
        trend_horizon=timedelta(hours=policy.trend.max_horizon_hours),
    )
