from __future__ import annotations

import json
import logging
import re
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from app.auth.context import current_user_id, optional_user_id
from app.auth.crypto import decrypt_secret, encrypt_secret
from app.config import Settings, get_settings
from app.db import get_db, utcnow

logger = logging.getLogger(__name__)

LLM_TIMEOUT_S = 30
# After a Gemini failure with Groq available, skip Gemini this long (quota resets are slow).
GEMINI_COOLDOWN_S = 300

GROQ_MODEL_PRESETS = [
    "openai/gpt-oss-120b",
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
]

GEMINI_MODEL_PRESETS = [
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-2.5-pro",
]


@dataclass(frozen=True)
class LLMCallResult:
    text: str
    provider: Literal["groq", "gemini"]
    model: str
    latency_ms: int
    fallback_from: str | None = None
    fallback_error: str | None = None


def mask_secret(value: str) -> str:
    raw = (value or "").strip()
    if not raw:
        return ""
    if len(raw) <= 8:
        return "••••"
    return f"{raw[:4]}••••{raw[-4:]}"


class LLMRouter:
    """Route cheap/fast tasks → Groq; long-context writing → Gemini."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self._groq = None
        self._gemini = None
        self._gemini_retry_at = 0.0

    @property
    def has_groq(self) -> bool:
        return bool(self.settings.groq_api_key)

    @property
    def has_gemini(self) -> bool:
        return bool(self.settings.gemini_api_key)

    def status(self) -> dict[str, Any]:
        return {
            "groq": self.has_groq,
            "gemini": self.has_gemini,
            "groq_model": self.settings.groq_model,
            "gemini_model": self.settings.gemini_model,
            "groq_masked": mask_secret(self.settings.groq_api_key),
            "gemini_masked": mask_secret(self.settings.gemini_api_key),
        }

    def _groq_client(self):
        if not self.has_groq:
            raise RuntimeError("GROQ_API_KEY missing")
        if self._groq is None:
            from groq import Groq

            self._groq = Groq(api_key=self.settings.groq_api_key, timeout=LLM_TIMEOUT_S)
        return self._groq

    def _gemini_client(self):
        if not self.has_gemini:
            raise RuntimeError("GEMINI_API_KEY missing")
        if self._gemini is None:
            from google import genai
            from google.genai import types

            # Bounded: a hung LLM call must not stall a fill/draft request indefinitely.
            self._gemini = genai.Client(
                api_key=self.settings.gemini_api_key,
                http_options=types.HttpOptions(timeout=LLM_TIMEOUT_S * 1000),
            )
        return self._gemini

    def _groq_complete(self, system: str, user: str, *, json_mode: bool) -> str:
        kwargs: dict[str, Any] = {
            "model": self.settings.groq_model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "temperature": 0.2,
        }
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        res = self._groq_client().chat.completions.create(**kwargs)
        return res.choices[0].message.content or ""

    def _gemini_complete(self, system: str, user: str, *, json_mode: bool) -> str:
        from google.genai import types

        prompt = f"{system}\n\n{user}"
        config = None
        if json_mode:
            prompt += "\n\nRespond with valid JSON only."
            config = types.GenerateContentConfig(response_mime_type="application/json")
        res = self._gemini_client().models.generate_content(
            model=self.settings.gemini_model,
            contents=prompt,
            config=config,
        )
        return res.text or ""

    def complete_fast_traced(self, system: str, user: str, *, json_mode: bool = False) -> LLMCallResult:
        """Groq first; fall back to Gemini with full metadata."""
        fallback_from: str | None = None
        fallback_error: str | None = None
        if self.has_groq:
            t0 = time.monotonic()
            try:
                text = self._groq_complete(system, user, json_mode=json_mode)
                return LLMCallResult(
                    text=text,
                    provider="groq",
                    model=self.settings.groq_model,
                    latency_ms=int((time.monotonic() - t0) * 1000),
                )
            except Exception as exc:
                if not self.has_gemini:
                    raise
                fallback_from = f"groq ({self.settings.groq_model})"
                fallback_error = f"{type(exc).__name__}: {str(exc)[:180]}"
                logger.warning("groq_failed fallback=gemini error=%s", type(exc).__name__)

        if self.has_gemini:
            t0 = time.monotonic()
            text = self._gemini_complete(system, user, json_mode=json_mode)
            return LLMCallResult(
                text=text,
                provider="gemini",
                model=self.settings.gemini_model,
                latency_ms=int((time.monotonic() - t0) * 1000),
                fallback_from=fallback_from,
                fallback_error=fallback_error,
            )

        raise RuntimeError("No LLM keys configured. Set GROQ_API_KEY and/or GEMINI_API_KEY.")

    def complete_smart_traced(self, system: str, user: str, *, json_mode: bool = False) -> LLMCallResult:
        """Gemini first; fall back to Groq on Gemini error (quota, outage, model retired)."""
        fallback_from: str | None = None
        fallback_error: str | None = None

        if self.has_gemini:
            in_cooldown = self.has_groq and time.monotonic() < self._gemini_retry_at
            if in_cooldown:
                fallback_from = f"gemini ({self.settings.gemini_model})"
                fallback_error = "cooldown active after recent Gemini error"
            else:
                t0 = time.monotonic()
                try:
                    text = self._gemini_complete(system, user, json_mode=json_mode)
                    return LLMCallResult(
                        text=text,
                        provider="gemini",
                        model=self.settings.gemini_model,
                        latency_ms=int((time.monotonic() - t0) * 1000),
                    )
                except Exception as exc:
                    if not self.has_groq:
                        raise
                    self._gemini_retry_at = time.monotonic() + GEMINI_COOLDOWN_S
                    fallback_from = f"gemini ({self.settings.gemini_model})"
                    fallback_error = f"{type(exc).__name__}: {str(exc)[:180]}"
                    logger.warning(
                        "gemini_failed fallback=groq cooldown_s=%d error=%s",
                        GEMINI_COOLDOWN_S,
                        type(exc).__name__,
                    )

        if self.has_groq:
            t0 = time.monotonic()
            text = self._groq_complete(system, user, json_mode=json_mode)
            return LLMCallResult(
                text=text,
                provider="groq",
                model=self.settings.groq_model,
                latency_ms=int((time.monotonic() - t0) * 1000),
                fallback_from=fallback_from,
                fallback_error=fallback_error,
            )

        raise RuntimeError("No LLM keys configured. Set GROQ_API_KEY and/or GEMINI_API_KEY.")

    def complete_fast(self, system: str, user: str, *, json_mode: bool = False) -> str:
        """Groq first; fall back to Gemini."""
        return self.complete_fast_traced(system, user, json_mode=json_mode).text

    def complete_smart(self, system: str, user: str, *, json_mode: bool = False) -> str:
        """Gemini first; fall back to Groq on Gemini error."""
        return self.complete_smart_traced(system, user, json_mode=json_mode).text

    def complete_json_traced(
        self, system: str, user: str, *, smart: bool = False
    ) -> tuple[dict[str, Any], LLMCallResult]:
        meta = (
            self.complete_smart_traced(system, user, json_mode=True)
            if smart
            else self.complete_fast_traced(system, user, json_mode=True)
        )
        return parse_json_object(meta.text), meta

    def complete_json(self, system: str, user: str, *, smart: bool = False) -> dict[str, Any]:
        parsed, _ = self.complete_json_traced(system, user, smart=smart)
        return parsed

    def test_provider(self, provider: Literal["groq", "gemini"]) -> dict[str, Any]:
        """Verify live connectivity and JSON response for one provider."""
        model = self.settings.groq_model if provider == "groq" else self.settings.gemini_model
        configured = self.has_groq if provider == "groq" else self.has_gemini
        if not configured:
            return {
                "provider": provider,
                "model": model,
                "ok": False,
                "latency_ms": 0,
                "error": f"{provider.upper()}_API_KEY not configured",
            }
        t0 = time.monotonic()
        try:
            if provider == "groq":
                raw = self._groq_complete('Return JSON: {"ok": true}', "ping", json_mode=True)
            else:
                raw = self._gemini_complete('Return JSON: {"ok": true}', "ping", json_mode=True)
            parsed = parse_json_object(raw)
            return {
                "provider": provider,
                "model": model,
                "ok": bool(parsed),
                "latency_ms": int((time.monotonic() - t0) * 1000),
                "error": None,
            }
        except Exception as exc:
            return {
                "provider": provider,
                "model": model,
                "ok": False,
                "latency_ms": int((time.monotonic() - t0) * 1000),
                "error": f"{type(exc).__name__}: {str(exc)[:220]}",
            }


def parse_json_object(text: str) -> dict[str, Any]:
    text = text.strip()
    try:
        obj = json.loads(text)
        if isinstance(obj, dict):
            return obj
    except json.JSONDecodeError:
        pass
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        obj = json.loads(match.group(0))
        if isinstance(obj, dict):
            return obj
    raise ValueError(f"LLM did not return JSON object: {text[:200]}")


_routers: dict[int, LLMRouter] = {}


def _user_settings(user_id: int) -> Settings:
    base = get_settings()
    with get_db() as conn:
        row = conn.execute("SELECT * FROM user_llm WHERE user_id = ?", (user_id,)).fetchone()
    if row is None:
        return base.model_copy(update={"groq_api_key": "", "gemini_api_key": ""})
    return base.model_copy(
        update={
            "groq_api_key": decrypt_secret(row["groq_key_enc"]),
            "gemini_api_key": decrypt_secret(row["gemini_key_enc"]),
            "groq_model": row["groq_model"] or base.groq_model,
            "gemini_model": row["gemini_model"] or base.gemini_model,
        }
    )


def get_llm() -> LLMRouter:
    user_id = current_user_id()
    router = _routers.get(user_id)
    if router is None:
        router = LLMRouter(_user_settings(user_id))
        _routers[user_id] = router
    return router


def reset_llm() -> LLMRouter:
    user_id = optional_user_id()
    if user_id is None:
        _routers.clear()
        return LLMRouter(get_settings().model_copy(update={"groq_api_key": "", "gemini_api_key": ""}))
    _routers.pop(user_id, None)
    return get_llm()


def _ensure_llm_row(user_id: int) -> None:
    settings = get_settings()
    with get_db() as conn:
        row = conn.execute("SELECT user_id FROM user_llm WHERE user_id = ?", (user_id,)).fetchone()
        if row is None:
            conn.execute(
                """
                INSERT INTO user_llm (user_id, groq_key_enc, gemini_key_enc, groq_model, gemini_model, updated_at)
                VALUES (?, NULL, NULL, ?, ?, ?)
                """,
                (user_id, settings.groq_model, settings.gemini_model, utcnow()),
            )


def get_llm_settings_public() -> dict[str, Any]:
    llm = get_llm()
    return {
        **llm.status(),
        "groq_models": GROQ_MODEL_PRESETS,
        "gemini_models": GEMINI_MODEL_PRESETS,
    }


def update_llm_settings(
    *,
    groq_api_key: str | None = None,
    gemini_api_key: str | None = None,
    groq_model: str | None = None,
    gemini_model: str | None = None,
    clear_groq: bool = False,
    clear_gemini: bool = False,
    env_path: Path | None = None,
) -> dict[str, Any]:
    """Store this user's keys encrypted. Host .env is never rewritten."""
    _ = env_path
    user_id = current_user_id()
    _ensure_llm_row(user_id)
    with get_db() as conn:
        row = conn.execute("SELECT * FROM user_llm WHERE user_id = ?", (user_id,)).fetchone()
        groq_enc = row["groq_key_enc"]
        gemini_enc = row["gemini_key_enc"]
        groq_model_value = row["groq_model"]
        gemini_model_value = row["gemini_model"]
        if clear_groq:
            groq_enc = None
        elif groq_api_key is not None and groq_api_key.strip():
            groq_enc = encrypt_secret(groq_api_key.strip().replace("\n", "").replace("\r", ""))
        if clear_gemini:
            gemini_enc = None
        elif gemini_api_key is not None and gemini_api_key.strip():
            gemini_enc = encrypt_secret(gemini_api_key.strip().replace("\n", "").replace("\r", ""))
        if groq_model is not None and groq_model.strip():
            groq_model_value = groq_model.strip().replace("\n", "").replace("\r", "")
        if gemini_model is not None and gemini_model.strip():
            gemini_model_value = gemini_model.strip().replace("\n", "").replace("\r", "")
        conn.execute(
            """
            UPDATE user_llm
            SET groq_key_enc = ?, gemini_key_enc = ?, groq_model = ?, gemini_model = ?, updated_at = ?
            WHERE user_id = ?
            """,
            (groq_enc, gemini_enc, groq_model_value, gemini_model_value, utcnow(), user_id),
        )
    reset_llm()
    return get_llm_settings_public()
