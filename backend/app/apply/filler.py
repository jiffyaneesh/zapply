from __future__ import annotations

import asyncio
import logging
import re
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from playwright.async_api import Page, async_playwright

from app.apply.choices import pick_many, pick_option, pick_school_option
from app.apply.drafting import MAX_DRAFTS_PER_FORM, draft_answer
from app.apply.extract import Control, extract_controls, selector_for
from app.apply.mapping import RESUME, SKIP, resolve_value
from app.profile.schema import Profile

logger = logging.getLogger(__name__)

OPERATION_TIMEOUT_S = 240
MAX_LISTED_OPTIONS = 40
YES_LIKE = {"yes", "true", "1", "on"}
CHOICE_KINDS = {"radio", "checkbox", "yesno"}

SUCCESS_TEXT = re.compile(
    r"thank\s*you|application\s+(has\s+been\s+|was\s+)?(submitted|received|sent)"
    r"|successfully\s+(submitted|applied)|we(?:'|’)?ve\s+received|we\s+have\s+received",
    re.I,
)
SUCCESS_URL = re.compile(r"confirm|thank|success|submitted", re.I)
ERROR_TEXT = re.compile(
    r"flagged|spam|there\s+(was|were)\s+(an?\s+)?error|please\s+(fill|complete|correct)"
    r"|required\s+field|is\s+required|try\s+again|something\s+went\s+wrong",
    re.I,
)
SUBMIT_BUTTON_PATTERNS = (r"Submit application", r"^Submit$", r"Send application")


def _rx(text: str) -> re.Pattern[str]:
    return re.compile(text, re.I)


_browser_slots: asyncio.Semaphore | None = None


def _browser_limit() -> asyncio.Semaphore:
    global _browser_slots
    if _browser_slots is None:
        from app.config import get_settings

        _browser_slots = asyncio.Semaphore(max(1, get_settings().browser_concurrency))
    return _browser_slots


@asynccontextmanager
async def _browser_page(headless: bool) -> AsyncIterator[Page]:
    async with _browser_limit():
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=headless)
            try:
                context = await browser.new_context(viewport={"width": 1280, "height": 900})
                yield await context.new_page()
            finally:
                await browser.close()


async def _wait_for_form(page: Page) -> None:
    # Ashby / Lever render the form client-side after domcontentloaded; both waits are best-effort
    # because a page with no network idle or no inputs is reported by the fill itself.
    try:
        await page.wait_for_load_state("networkidle", timeout=15000)
    except Exception:
        logger.debug("networkidle wait timed out url=%s", page.url)
    try:
        await page.wait_for_selector("input, textarea, select", timeout=10000)
    except Exception:
        logger.debug("no form controls appeared url=%s", page.url)


async def _click_apply_entry(page: Page) -> None:
    # Never match submit controls here: fill must not be able to submit.
    for pattern in (r"^Apply$", r"Apply for this job"):
        btn = page.get_by_role("button", name=_rx(pattern))
        try:
            if await btn.count():
                await btn.first.click(timeout=2000)
                await page.wait_for_timeout(700)
                return
        except Exception:
            logger.debug("apply button click failed pattern=%s", pattern)
    try:
        link = page.get_by_role("link", name=_rx(r"Apply"))
        if await link.count():
            await link.first.click(timeout=2000)
            await page.wait_for_timeout(700)
    except Exception:
        logger.debug("apply link click failed url=%s", page.url)


async def _open_application(page: Page, apply_url: str) -> None:
    await page.goto(apply_url, wait_until="domcontentloaded", timeout=60000)
    await _wait_for_form(page)
    await _click_apply_entry(page)
    await _wait_for_form(page)


def _wants_draft(kind: str, label: str) -> bool:
    """Only open-ended questions get drafts; short fact fields (phone, city) must come from the profile."""
    if kind == "textarea":
        return True
    if kind != "text":
        return False
    return label.endswith("?") or len(label) >= 60


def _entry(control: Control, value: str | None, source: str) -> dict[str, Any]:
    options = [o["label"] for o in control["options"] if o["label"]]
    entry: dict[str, Any] = {
        "name": control["name"],
        "label": control["label"] or control["name"],
        "type": control["kind"],
        "required": control["required"],
        "value": value,
        "source": source,
        "selector": selector_for(control["idx"]),
    }
    if options and len(options) <= MAX_LISTED_OPTIONS:
        entry["options"] = options
    return entry


class FillFailure(Exception):
    """Expected, reportable reason a control could not be filled (not a bug)."""


FREE_TEXT_COMBOBOX_SOURCES = {"location", "personal.city"}


async def _fill_combobox(page: Page, control: Control, value: str, source: str) -> str:
    loc = page.locator(selector_for(control["idx"])).first
    await loc.click(timeout=3000)
    await loc.press_sequentially(value, delay=25)
    options = page.get_by_role("option")
    try:
        await options.first.wait_for(state="visible", timeout=4000)
    except Exception as exc:
        raise FillFailure(f"no suggestion offered for {value!r}") from exc
    texts = [t.strip() for t in await options.all_inner_texts()]
    index = pick_option(texts, value)
    if index is None and source in FREE_TEXT_COMBOBOX_SOURCES:
        # Places autocompletes return full addresses; the top hit for the typed city is the intent.
        index = 0
    if index is None:
        raise FillFailure(f"no listed option matches {value!r}")
    await options.nth(index).click(timeout=3000)
    return await loc.input_value() or texts[index]


async def _fill_select(page: Page, control: Control, value: str, source: str) -> str:
    labels = [o["label"] for o in control["options"]]
    if source == "school":
        index = pick_school_option(labels, value, question=control["label"])
    else:
        index = pick_option(labels, value)
    if index is None:
        raise FillFailure(f"no option matches {value!r}")
    await page.locator(selector_for(control["idx"])).first.select_option(index=index)
    return labels[index]


async def _fill_choice(page: Page, control: Control, value: str) -> str:
    kind = control["kind"]
    labels = [o["label"] for o in control["options"]]
    values = [o["value"] for o in control["options"]]

    if kind == "checkbox":
        if len(labels) == 1 and value.strip().lower() in YES_LIKE:
            indexes = [0]
        else:
            indexes = pick_many(labels, value) or pick_many(values, value)
        if not indexes:
            raise FillFailure(f"no option matches {value!r}")
        for i in indexes:
            await page.locator(selector_for(control["options"][i]["idx"])).first.check(force=True)
        return "; ".join(labels[i] for i in indexes)

    index = pick_option(labels, value)
    if index is None:
        index = pick_option(values, value)
    if index is None:
        raise FillFailure(f"no option matches {value!r}")
    target = page.locator(selector_for(control["options"][index]["idx"])).first
    if kind == "yesno":
        await target.click(timeout=3000)
    else:
        await target.check(force=True)
    return labels[index]


async def _fill_control(
    page: Page, control: Control, value: str, source: str, resume_pdf: Path | None
) -> str:
    """Apply one resolved value to the live form; returns what ended up in the field."""
    kind = control["kind"]
    loc = page.locator(selector_for(control["idx"])).first
    if kind == "file":
        if value != RESUME or not resume_pdf or not resume_pdf.exists():
            raise FillFailure("no resume pdf")
        await loc.set_input_files(str(resume_pdf))
        return resume_pdf.name
    if kind in CHOICE_KINDS:
        return await _fill_choice(page, control, value)
    if kind == "select":
        return await _fill_select(page, control, value, source)
    if kind == "combobox":
        return await _fill_combobox(page, control, value, source)
    await loc.fill(value, timeout=5000)
    if kind == "date":
        await loc.press("Escape")
        if not await loc.input_value():
            raise FillFailure("date picker rejected the value")
    return value


def _field_type_for_mapping(kind: str) -> str:
    """mapping.py guards by coarse type: yes/no style controls behave like radios."""
    return "radio" if kind in {"yesno", "radio"} else kind


async def fill_page(
    page: Page,
    *,
    profile: Profile,
    cover_letter: str,
    resume_pdf: Path | None,
    job: dict[str, Any] | None = None,
    draft_enabled: bool = True,
) -> dict[str, Any]:
    """draft_enabled=False on submit: the reviewed session is the only source of answers."""
    controls = await extract_controls(page)
    filled: list[dict[str, Any]] = []
    missing: list[dict[str, Any]] = []
    drafts_used = 0

    for control in controls:
        if not control["visible"]:
            continue
        label = control["label"] or control["name"]
        value, source = resolve_value(
            label=label,
            name=control["name"],
            field_type=_field_type_for_mapping(control["kind"]),
            profile=profile,
            cover_letter=cover_letter,
            answer_bank=profile.answer_bank,
        )

        if value == SKIP:
            if control["required"]:
                missing.append({**_entry(control, None, source), "reason": "eeo: answer manually"})
            continue

        if value is None:
            if (
                draft_enabled
                and label
                and _wants_draft(control["kind"], label)
                and drafts_used < MAX_DRAFTS_PER_FORM
            ):
                drafts_used += 1
                draft = await draft_answer(label, job or {}, profile)
                if draft:
                    # Drafts are never filled into the form. They wait in missing for explicit confirmation.
                    missing.append({**_entry(control, None, "ai_draft"), "draft": draft})
                    continue
            if control["required"]:
                missing.append(_entry(control, None, source))
            continue

        try:
            shown = await _fill_control(page, control, value, source, resume_pdf)
        except FillFailure as exc:
            if control["required"]:
                missing.append({**_entry(control, None, source), "reason": str(exc)})
            continue
        except Exception as exc:
            logger.warning("fill_error kind=%s label=%r error=%s", control["kind"], label[:60], type(exc).__name__)
            if control["required"]:
                missing.append({**_entry(control, None, source), "error": str(exc)[:200]})
            continue
        filled.append(_entry(control, shown, source))

    return {"filled": filled, "missing": missing}


async def run_fill(
    apply_url: str,
    *,
    profile: Profile,
    cover_letter: str,
    resume_pdf: Path | None,
    artifact_dir: Path,
    job: dict[str, Any],
    headless: bool = True,
) -> dict[str, Any]:
    artifact_dir.mkdir(parents=True, exist_ok=True)
    screenshot = artifact_dir / "fill.png"

    try:
        async with asyncio.timeout(OPERATION_TIMEOUT_S), _browser_page(headless) as page:
            try:
                await _open_application(page, apply_url)
                result = await fill_page(
                    page,
                    profile=profile,
                    cover_letter=cover_letter,
                    resume_pdf=resume_pdf,
                    job=job,
                )
                await page.screenshot(path=str(screenshot), full_page=True)
            except Exception:
                await _best_effort_screenshot(page, screenshot)
                raise
    except Exception as exc:
        logger.warning("fill_failed url=%s error=%s", apply_url, type(exc).__name__)
        return {
            "status": "failed",
            "filled": [],
            "missing": [],
            "screenshot_path": str(screenshot) if screenshot.exists() else None,
            "approval_code": None,
            "apply_url": apply_url,
            "error": f"{type(exc).__name__}: {exc}"[:300],
        }
    is_ready = not result["missing"]
    return {
        "status": "ready_submit" if is_ready else "needs_input",
        "filled": result["filled"],
        "missing": result["missing"],
        "screenshot_path": str(screenshot),
        "approval_code": secrets.token_hex(4) if is_ready else None,
        "apply_url": apply_url,
        "error": None,
    }


async def _best_effort_screenshot(page: Page, path: Path) -> None:
    try:
        await page.screenshot(path=str(path), full_page=True)
    except Exception:
        logger.debug("failure screenshot unavailable path=%s", path)


async def _body_text(page: Page) -> str:
    try:
        return await page.evaluate("() => document.body ? document.body.innerText : ''")
    except Exception:
        # Navigation in flight; treat as no text this poll.
        return ""


async def _confirm_submission(page: Page, *, text_before: str, url_before: str) -> tuple[str, str | None]:
    """Decide whether the click actually produced a submission.

    Success text only counts if it was absent before the click. Anything undecidable is
    'unconfirmed' so a human checks it; it is never reported as submitted.
    """
    success_already_present = bool(SUCCESS_TEXT.search(text_before))
    for _ in range(20):
        await page.wait_for_timeout(500)
        text = await _body_text(page)
        if not success_already_present and SUCCESS_TEXT.search(text):
            return "submitted", None
        if page.url != url_before and SUCCESS_URL.search(page.url):
            return "submitted", None
        invalid = await page.locator('[aria-invalid="true"]').count()
        error = ERROR_TEXT.search(text)
        if invalid or (error and not ERROR_TEXT.search(text_before)):
            detail = error.group(0) if error else f"{invalid} invalid field(s)"
            return "failed", f"form rejected the submission: {detail}"
    return "unconfirmed", "no confirmation page or message detected"


async def _click_submit(page: Page) -> bool:
    for pattern in SUBMIT_BUTTON_PATTERNS:
        btn = page.get_by_role("button", name=_rx(pattern))
        if await btn.count():
            await btn.first.click(timeout=5000)
            return True
    sub = page.locator('input[type="submit"]')
    if await sub.count():
        await sub.first.click(timeout=5000)
        return True
    return False


async def run_submit(
    apply_url: str,
    *,
    profile: Profile,
    cover_letter: str,
    resume_pdf: Path | None,
    artifact_dir: Path,
    headless: bool = True,
) -> dict[str, Any]:
    artifact_dir.mkdir(parents=True, exist_ok=True)
    screenshot = artifact_dir / "submit.png"

    def outcome(status: str, error: str | None, final_url: str | None = None) -> dict[str, Any]:
        return {
            "status": status,
            "screenshot_path": str(screenshot) if screenshot.exists() else None,
            "error": error,
            "final_url": final_url,
        }

    try:
        async with asyncio.timeout(OPERATION_TIMEOUT_S), _browser_page(headless) as page:
            try:
                await _open_application(page, apply_url)
                result = await fill_page(
                    page,
                    profile=profile,
                    cover_letter=cover_letter,
                    resume_pdf=resume_pdf,
                    draft_enabled=False,
                )
                if result["missing"]:
                    # The live form no longer matches what the user reviewed; do not guess.
                    await _best_effort_screenshot(page, screenshot)
                    labels = ", ".join(m["label"][:40] for m in result["missing"][:3])
                    return outcome("failed", f"form changed since review; unresolved: {labels}")

                text_before = await _body_text(page)
                url_before = page.url
                if not await _click_submit(page):
                    await _best_effort_screenshot(page, screenshot)
                    return outcome("failed", "No submit control found")
                status, detail = await _confirm_submission(page, text_before=text_before, url_before=url_before)
                await page.screenshot(path=str(screenshot), full_page=True)
                return outcome(status, detail, page.url)
            except Exception:
                await _best_effort_screenshot(page, screenshot)
                raise
    except Exception as exc:
        logger.warning("submit_failed url=%s error=%s", apply_url, type(exc).__name__)
        return outcome("failed", f"{type(exc).__name__}: {exc}"[:300])
