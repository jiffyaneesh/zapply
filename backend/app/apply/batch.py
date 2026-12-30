"""Sequential batch execution for fill/submit with pacing, cancellation and a circuit breaker.

One batch at a time, one job at a time: applying is rate-limited by employers and every item
launches a real browser, so concurrency would only add ban risk and memory pressure.
"""

from __future__ import annotations

import asyncio
import secrets
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Literal

BatchKind = Literal["fill", "submit"]
FAILURE_STATUSES = {"failed", "error"}

# work(job_id) -> (status, detail). Raising is also allowed and recorded as status "error".
Work = Callable[[int], Awaitable[tuple[str, str | None]]]


class BatchBusy(RuntimeError):
    """A batch is already running."""


@dataclass
class BatchItem:
    job_id: int
    status: str = "pending"
    detail: str | None = None


@dataclass
class Batch:
    id: str
    kind: BatchKind
    items: list[BatchItem]
    state: Literal["running", "done", "cancelled", "aborted"] = "running"
    abort_reason: str | None = None

    def snapshot(self) -> dict[str, object]:
        return {
            "id": self.id,
            "kind": self.kind,
            "state": self.state,
            "abort_reason": self.abort_reason,
            "total": len(self.items),
            "done": sum(1 for i in self.items if i.status != "pending"),
            "items": [{"job_id": i.job_id, "status": i.status, "detail": i.detail} for i in self.items],
        }


@dataclass
class BatchRunner:
    delay_s: float
    max_consecutive_failures: int
    _batch: Batch | None = None
    _task: asyncio.Task[None] | None = field(default=None, repr=False)

    @property
    def current(self) -> Batch | None:
        return self._batch

    def start(self, kind: BatchKind, job_ids: list[int], work: Work) -> Batch:
        if self._task and not self._task.done():
            raise BatchBusy("a batch is already running")
        batch = Batch(id=secrets.token_hex(4), kind=kind, items=[BatchItem(j) for j in job_ids])
        self._batch = batch
        self._task = asyncio.create_task(self._run(batch, work), name=f"batch-{batch.id}")
        return batch

    async def _run(self, batch: Batch, work: Work) -> None:
        consecutive_failures = 0
        try:
            for position, item in enumerate(batch.items):
                if position:
                    await asyncio.sleep(self.delay_s)
                item.status, item.detail = await self._run_one(item.job_id, work)
                consecutive_failures = consecutive_failures + 1 if item.status in FAILURE_STATUSES else 0
                if consecutive_failures >= self.max_consecutive_failures:
                    batch.state = "aborted"
                    batch.abort_reason = f"{consecutive_failures} consecutive failures"
                    return
            batch.state = "done"
        except asyncio.CancelledError:
            batch.state = "cancelled"
            raise

    @staticmethod
    async def _run_one(job_id: int, work: Work) -> tuple[str, str | None]:
        try:
            return await work(job_id)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            return "error", f"{type(exc).__name__}: {exc}"[:300]

    async def cancel(self) -> None:
        task = self._task
        if task and not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    async def wait(self) -> None:
        """Block until the current batch finishes (used by tests and shutdown)."""
        if self._task:
            await asyncio.gather(self._task, return_exceptions=True)


class BatchRegistry:
    """One sequential runner per signed-in user. Chromium slots stay process-wide."""

    def __init__(self, delay_s: float, max_consecutive_failures: int):
        self.delay_s = delay_s
        self.max_consecutive_failures = max_consecutive_failures
        self._runners: dict[int, BatchRunner] = {}

    def for_user(self, user_id: int) -> BatchRunner:
        runner = self._runners.get(user_id)
        if runner is None:
            runner = BatchRunner(self.delay_s, self.max_consecutive_failures)
            self._runners[user_id] = runner
        return runner

    async def cancel_all(self) -> None:
        for runner in list(self._runners.values()):
            await runner.cancel()
