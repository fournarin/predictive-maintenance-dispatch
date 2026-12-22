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


# Step 2 (ADR-154): a draft is checked and handed back, never written.


def _base(client: TestClient, name: str) -> tuple[str, str]:
    body = client.get("/settings").json()
    one = next(each for each in body["files"] if each["name"] == name)
    return one["text"], one["sha256"]


def test_a_draft_is_checked_by_the_loader_and_its_safety_changes_are_named(
    world: dict[str, Any],
) -> None:
    client, config = world["client"], world["config"]
    _as(client, Role.ENGINEER)
    text, sha = _base(client, "rules.yaml")
    edited = text.replace("threshold: 85.0", "threshold: 88.0", 1)
    assert edited != text, "the test edits the first threshold in rules.yaml"
    before = sorted(p.name for p in config.iterdir())

    body = client.post(
        "/settings/rules.yaml/check", json={"text": edited, "base_sha256": sha}
    ).json()

    assert body["valid"] is True and body["problems"] == []
    assert body["base_is_current"] is True
    assert "-    threshold: 85.0" in body["diff"] and "+    threshold: 88.0" in body["diff"]
    (change,) = body["changes"]
    assert change["path"] == "rules[R-motor-temp-high].threshold"
    assert (change["before"], change["after"], change["safety"]) == ("85.0", "88.0", True)
    assert (config / "rules.yaml").read_text(encoding="utf-8") == text, "nothing written"
    assert sorted(p.name for p in config.iterdir()) == before, "nothing left beside it"


def test_a_draft_is_judged_with_the_other_files_and_its_problems_come_back(
    world: dict[str, Any],
) -> None:
    client = world["client"]
    _as(client, Role.SUPERVISOR)
    text, sha = _base(client, "rules.yaml")
    # A rule on a model the plant does not have is only wrong across files.
    broken = text.replace("machine_model: R-2000iC", "machine_model: NO-SUCH-MODEL", 1)
    body = client.post(
        "/settings/rules.yaml/check", json={"text": broken, "base_sha256": sha}
    ).json()
    assert body["valid"] is False and body["problems"]
    response = client.post(
        "/settings/rules.yaml/revision", json={"text": broken, "base_sha256": sha}
    )
    assert response.status_code == 422, "an invalid file is never handed out"


def test_a_valid_draft_downloads_as_the_new_revision(world: dict[str, Any]) -> None:
    client = world["client"]
    _as(client, Role.ENGINEER)
    text, sha = _base(client, "policy.yaml")
    edited = text + "\n# checked on the screen\n"
    response = client.post(
        "/settings/policy.yaml/revision", json={"text": edited, "base_sha256": sha}
    )
    assert response.status_code == 200
    assert response.text == edited
    assert 'filename="policy.yaml"' in response.headers["content-disposition"]
    assert len(response.headers["x-config-sha256"]) == 64


def test_a_draft_started_before_the_file_changed_says_so(world: dict[str, Any]) -> None:
    client, config = world["client"], world["config"]
    _as(client, Role.ENGINEER)
    text, sha = _base(client, "policy.yaml")
    (config / "policy.yaml").write_text(text + "\n# someone else\n", encoding="utf-8")
    body = client.post(
        "/settings/policy.yaml/check", json={"text": text, "base_sha256": sha}
    ).json()
    assert body["valid"] is True and body["base_is_current"] is False


def test_drafts_are_refused_to_a_technician_another_file_and_an_oversized_text(
    world: dict[str, Any],
) -> None:
    client = world["client"]
    _as(client, Role.TECHNICIAN)
    draft = {"text": "version: 1\n", "base_sha256": ""}
    assert client.post("/settings/rules.yaml/check", json=draft).status_code == 403
    _as(client, Role.ENGINEER)
    assert client.post("/settings/secrets.yaml/check", json=draft).status_code == 404
    huge = {"text": "#" * (256 * 1024 + 1), "base_sha256": ""}
    assert client.post("/settings/rules.yaml/check", json=huge).status_code == 422
