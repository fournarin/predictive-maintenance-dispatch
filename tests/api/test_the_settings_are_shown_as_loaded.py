"""The configuration, read-only, as the system loaded it (PHASE-2 item 4, ADR-151)."""

from __future__ import annotations

import os
import shutil
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from psycopg import connect
from psycopg_pool import ConnectionPool

from pdm.api.app import create_app
from pdm.contracts import Role, UserId
from pdm.platform.auth.service import Authentication, LocalAccounts
from pdm.platform.clock import SimulatedClock
from pdm.platform.documents import DocumentLibrary
from pdm.platform.objects import FilesystemObjectStore

pytestmark = pytest.mark.db

NOW = datetime(2026, 3, 3, 8, 0, tzinfo=UTC)
PASSWORD = "correct horse battery staple"
PEOPLE = {
    Role.ENGINEER: "eng-1",
    Role.SUPERVISOR: "sup-1",
    Role.TECHNICIAN: "tech-1",
    Role.OPERATOR: "op-1",
}


@pytest.fixture
def world(tmp_path: Path) -> Iterator[dict[str, Any]]:
    url = os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("DATABASE_URL is not set")
    config = tmp_path / "config"
    shutil.copytree("config", config)
    clock = SimulatedClock(NOW)
    auth = Authentication(LocalAccounts(), clock)
    with connect(url) as conn:
        conn.execute("TRUNCATE access_log, session, account CASCADE")
        for role, user in PEOPLE.items():
            auth.create_account(
                conn, user=UserId(user), display_name=user, role=role, password=PASSWORD
            )
        conn.commit()
    pool = ConnectionPool(url, min_size=1, max_size=2, open=True)
    library = DocumentLibrary(FilesystemObjectStore(tmp_path / "objects"), clock)
    app = create_app(pool=pool, library=library, clock=clock, config_dir=config)
    try:
        with TestClient(app) as client:
            yield {"client": client, "config": config}
    finally:
        pool.close()


def _as(client: TestClient, role: Role) -> None:
    client.cookies.clear()
    response = client.post("/sessions", json={"user": PEOPLE[role], "password": PASSWORD})
    assert response.status_code == 201, response.text


def test_the_files_are_shown_with_their_comments_and_the_tables_they_load(
    world: dict[str, Any],
) -> None:
    client = world["client"]
    _as(client, Role.ENGINEER)
    body = client.get("/settings").json()
    assert [one["name"] for one in body["files"]] == ["plant.yaml", "rules.yaml", "policy.yaml"]
    policy = next(one for one in body["files"] if one["name"] == "policy.yaml")
    assert "# ADR-149" in policy["text"] and policy["as_loaded"] is True
    assert body["valid"] is True and body["problems"] == []
    assert body["machines"] and body["shifts"] and body["rules"] and body["skills"]
    assert body["measure_attempts"] == 3


def test_a_changed_file_is_said_to_need_a_restart_and_a_broken_one_to_be_invalid(
    world: dict[str, Any],
) -> None:
    client, config = world["client"], world["config"]
    _as(client, Role.SUPERVISOR)
    policy = config / "policy.yaml"
    policy.write_text(policy.read_text(encoding="utf-8") + "\n# a note\n", encoding="utf-8")
    body = client.get("/settings").json()
    changed = next(one for one in body["files"] if one["name"] == "policy.yaml")
    assert changed["as_loaded"] is False and body["valid"] is True
    policy.write_text("version: 1\n", encoding="utf-8")
    body = client.get("/settings").json()
    assert body["valid"] is False and body["problems"]


def test_download_gives_the_file_as_it_is(world: dict[str, Any]) -> None:
    client, config = world["client"], world["config"]
    _as(client, Role.ENGINEER)
    response = client.get("/settings/rules.yaml")
    assert response.status_code == 200
    assert response.text == (config / "rules.yaml").read_text(encoding="utf-8")
    assert "attachment" in response.headers["content-disposition"]
    # Starlette refuses a slash in the name; the list of three refuses the rest.
    assert client.get("/settings/..%2Fpyproject.toml").status_code == 404
    assert client.get("/settings/secrets.yaml").status_code == 404


def test_a_technician_is_not_shown_the_settings(world: dict[str, Any]) -> None:
    client = world["client"]
    _as(client, Role.TECHNICIAN)
    assert client.get("/settings").status_code == 403
    assert client.get("/settings/plant.yaml").status_code == 403


def test_a_missing_file_is_reported_not_a_failed_page(world: dict[str, Any]) -> None:
    client, config = world["client"], world["config"]
    _as(client, Role.ENGINEER)
    (config / "rules.yaml").unlink()
    body = client.get("/settings").json()
    rules = next(one for one in body["files"] if one["name"] == "rules.yaml")
    assert rules["readable"] is False and body["valid"] is False
    assert any("rules.yaml" in problem for problem in body["problems"])
    assert client.get("/settings/rules.yaml").status_code == 404


def test_a_broken_file_gives_its_problems_one_each_without_a_header(
    world: dict[str, Any],
) -> None:
    client, config = world["client"], world["config"]
    _as(client, Role.ENGINEER)
    (config / "policy.yaml").write_text("foo: [1,\n", encoding="utf-8")
    problems = client.get("/settings").json()["problems"]
    assert len(problems) == 1 and "policy.yaml" in problems[0]
    assert "configuration is not usable" not in problems[0]


def test_an_operator_and_nobody_are_not_shown_the_settings(world: dict[str, Any]) -> None:
    client = world["client"]
    _as(client, Role.OPERATOR)
    assert client.get("/settings").status_code == 403
    client.cookies.clear()
    assert client.get("/settings").status_code == 401
