"""When each part of the demo plant was last put right (ADR-156).

The one place that joins a closed job to the sensor behind it. `work_order`
belongs to layer 2 and `finding` to layer 1, so this is two queries and a join
in the composition root rather than one statement across both (ADR-030), the
same shape as `TriggerLoop.under_repair`.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from psycopg import Connection

from pdm.contracts import MachineId, RuleId
from pdm.triggers import repo as findings
from pdm.work import repo as work

_FORECAST = "/trend"


def last_serviced(conn: Connection[Any]) -> dict[tuple[MachineId, RuleId], datetime]:
    """The latest repair for each (machine, rule), a forecast counting for its rule."""
    repaired = work.repaired_findings(conn)
    latest: dict[tuple[MachineId, RuleId], datetime] = {}
    for ref, (machine, rule) in findings.rule_of_each(conn, list(repaired)).items():
        tag = (machine, RuleId(str(rule).removesuffix(_FORECAST)))
        latest[tag] = max(repaired[ref], latest.get(tag, repaired[ref]))
    return latest
