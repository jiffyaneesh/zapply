from __future__ import annotations

import asyncio

import pytest

from app.apply.batch import BatchBusy, BatchRunner


def make_runner(max_failures: int = 3) -> BatchRunner:
    return BatchRunner(delay_s=0, max_consecutive_failures=max_failures)


async def test_runs_every_job_in_order() -> None:
    seen: list[int] = []

    async def work(job_id: int) -> tuple[str, str | None]:
        seen.append(job_id)
        return "ready_submit", None

    runner = make_runner()
    runner.start("fill", [3, 1, 2], work)
    await runner.wait()
    assert seen == [3, 1, 2]
    assert runner.current is not None and runner.current.state == "done"
    assert [i.status for i in runner.current.items] == ["ready_submit"] * 3


async def test_one_batch_at_a_time() -> None:
    gate = asyncio.Event()

    async def work(_job_id: int) -> tuple[str, str | None]:
        await gate.wait()
        return "ok", None

    runner = make_runner()
    runner.start("fill", [1], work)
    with pytest.raises(BatchBusy):
        runner.start("fill", [2], work)
    gate.set()
    await runner.wait()


async def test_exception_is_recorded_not_raised() -> None:
    async def work(job_id: int) -> tuple[str, str | None]:
        if job_id == 2:
            raise RuntimeError("boom")
        return "ready_submit", None

    runner = make_runner()
    runner.start("fill", [1, 2, 3], work)
    await runner.wait()
    statuses = [i.status for i in runner.current.items]
    assert statuses == ["ready_submit", "error", "ready_submit"]
    assert "boom" in (runner.current.items[1].detail or "")


async def test_circuit_breaker_aborts_after_consecutive_failures() -> None:
    calls: list[int] = []

    async def work(job_id: int) -> tuple[str, str | None]:
        calls.append(job_id)
        return "failed", "site down"

    runner = make_runner(max_failures=2)
    runner.start("submit", [1, 2, 3, 4], work)
    await runner.wait()
    assert calls == [1, 2]
    assert runner.current.state == "aborted"
    assert [i.status for i in runner.current.items][2:] == ["pending", "pending"]


async def test_success_resets_the_failure_streak() -> None:
    async def work(job_id: int) -> tuple[str, str | None]:
        return ("failed", None) if job_id % 2 else ("submitted", None)

    runner = make_runner(max_failures=2)
    runner.start("submit", [1, 2, 3, 4, 5], work)
    await runner.wait()
    assert runner.current.state == "done"


async def test_cancel_stops_remaining_jobs() -> None:
    started = asyncio.Event()
    release = asyncio.Event()
    calls: list[int] = []

    async def work(job_id: int) -> tuple[str, str | None]:
        calls.append(job_id)
        started.set()
        await release.wait()
        return "ok", None

    runner = make_runner()
    runner.start("fill", [1, 2, 3], work)
    await started.wait()
    await runner.cancel()
    assert runner.current.state == "cancelled"
    assert calls == [1]
    # A new batch can start after a cancel.
    release.set()
    runner.start("fill", [9], work)
    await runner.wait()
