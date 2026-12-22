"""A comment on a work order as the screens receive it (ADR-153)."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from psycopg import Connection
from pydantic import BaseModel, ConfigDict

from pdm.contracts import UserId
from pdm.platform.auth import repo as auth_repo
from pdm.work import repo as work_repo


class CommentView(BaseModel):
    model_config = ConfigDict(frozen=True)

    author: str
    # The display name; an id with no account shows as itself.
    author_name: str
    at: datetime
    text: str


def comment_view(conn: Connection[Any], one: work_repo.Comment) -> CommentView:
    account = auth_repo.account(conn, UserId(one.author))
    return CommentView(
        author=one.author,
        author_name=account.display_name if account is not None else one.author,
        at=one.written_at,
        text=one.body,
    )


def on_the_order(conn: Connection[Any], work_order_ref: str) -> tuple[CommentView, ...]:
    return tuple(comment_view(conn, one) for one in work_repo.comments(conn, work_order_ref))
