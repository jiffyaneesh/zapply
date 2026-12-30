"""Request- and task-scoped current user.

HTTP middleware sets the user for a request. Batch work captures the id because
the task outlives that request. Domain functions read this instead of threading
a user id through every signature.

Callers: app.main (middleware), app.api.routes, app.apply.runner, app.match.scorer,
app.trace, app.llm.router, app.tailor.pdf, app.apply.batch.
No existing module stores a signed-in user. Search of backend/app found no user_id,
password_hash, or session store.
"""

from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar, Token
from typing import Iterator

_user_id: ContextVar[int | None] = ContextVar("zapply_user_id", default=None)


class MissingUser(RuntimeError):
    """A domain operation ran without a signed-in user."""


def current_user_id() -> int:
    user_id = _user_id.get()
    if user_id is None:
        raise MissingUser("no signed-in user")
    return user_id


def optional_user_id() -> int | None:
    return _user_id.get()


def set_user_id(user_id: int | None) -> Token[int | None]:
    return _user_id.set(user_id)


def reset_user_id(token: Token[int | None]) -> None:
    _user_id.reset(token)


@contextmanager
def user_scope(user_id: int) -> Iterator[None]:
    token = set_user_id(user_id)
    try:
        yield
    finally:
        reset_user_id(token)
