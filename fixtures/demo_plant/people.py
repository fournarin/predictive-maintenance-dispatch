"""The people of the demo plant. None of them exists (ADR-078)."""

from __future__ import annotations

from typing import NamedTuple

from pdm.contracts import Role, SkillId, UserId


class Person(NamedTuple):
    user: UserId
    name: str
    role: Role
    password: str
    skills: tuple[SkillId, ...] = ()


def _skills(*names: str) -> tuple[SkillId, ...]:
    return tuple(SkillId(name) for name in names)


MECHANIC = _skills("robot_mechanical", "hydraulics")
ELECTRICIAN = _skills("electrical", "robot_controls")
SENIOR = _skills("robot_mechanical", "electrical", "robot_controls")

# The first four accounts are the ones `seed_demo.py` makes, with the same names
# and passwords, so `docs/demo.md` reads the same on either plant.
DESK = (
    Person(UserId("sup-1"), "อนันต์", Role.SUPERVISOR, "demo-supervisor"),
    Person(UserId("eng-1"), "ปราณี", Role.ENGINEER, "demo-engineer"),
    Person(UserId("op-1"), "มาลี", Role.OPERATOR, "demo-operator"),
    Person(UserId("op-2"), "บุญมี", Role.OPERATOR, "demo-operator-2"),
    Person(UserId("op-3"), "ศิริพร", Role.OPERATOR, "demo-operator-3"),
)

_CREWS = (
    (("สมชาย", SENIOR), ("วิชัย", ELECTRICIAN), ("พิมพ์ชนก", ELECTRICIAN), ("ธีรพงษ์", MECHANIC)),
    (("กิตติ", SENIOR), ("สุรชัย", ELECTRICIAN), ("อรอุมา", ELECTRICIAN), ("ประเสริฐ", MECHANIC)),
    (("ณัฐพล", SENIOR), ("มานพ", ELECTRICIAN), ("จิราพร", ELECTRICIAN), ("สมศักดิ์", MECHANIC)),
)


def _crew(index: int) -> tuple[Person, ...]:
    people = []
    for place, (name, skills) in enumerate(_CREWS[index], start=1):
        number = index * 4 + place
        password = "demo-technician" if number == 1 else f"demo-technician-{number}"
        people.append(
            Person(UserId(f"tech-{number}"), name, Role.TECHNICIAN, password, tuple(skills))
        )
    return tuple(people)


# The first crew works the shift that is running when the demo is seeded, so
# `tech-1` has work whatever the hour; the other two follow in turn.
CREWS: tuple[tuple[Person, ...], ...] = tuple(_crew(index) for index in range(3))
TECHNICIANS = tuple(person for crew in CREWS for person in crew)
EVERYONE = (*DESK, *TECHNICIANS)
