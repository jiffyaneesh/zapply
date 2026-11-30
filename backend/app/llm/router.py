from __future__ import annotations

import json
import logging
import re
import time
from typing import Any

from app.config import Settings, get_settings

logger = logging.getLogger(__name__)

LLM_TIMEOUT_S = 30
# After a Gemini failure with Groq available, skip Gemini this long (quota resets are slow).
GEMINI_COOLDOWN_S = 300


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

    def complete_fast(self, system: str, user: str, *, json_mode: bool = False) -> str:
        """Groq first; fall back to Gemini."""
        if self.has_groq:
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

        if self.has_gemini:
            return self.complete_smart(system, user, json_mode=json_mode)

        raise RuntimeError("No LLM keys configured. Set GROQ_API_KEY and/or GEMINI_API_KEY.")

    def complete_smart(self, system: str, user: str, *, json_mode: bool = False) -> str:
        """Gemini first; fall back to Groq on Gemini error (quota, outage, model retired)."""
        if self.has_gemini and (not self.has_groq or time.monotonic() >= self._gemini_retry_at):
            try:
                return self._gemini_complete(system, user, json_mode=json_mode)
            except Exception as exc:
                if not self.has_groq:
                    raise
                self._gemini_retry_at = time.monotonic() + GEMINI_COOLDOWN_S
                logger.warning(
                    "gemini_failed fallback=groq cooldown_s=%d error=%s", GEMINI_COOLDOWN_S, type(exc).__name__
                )

        if self.has_groq:
            return self.complete_fast(system, user, json_mode=json_mode)

        raise RuntimeError("No LLM keys configured. Set GROQ_API_KEY and/or GEMINI_API_KEY.")

    def _gemini_complete(self, system: str, user: str, *, json_mode: bool) -> str:
        prompt = f"{system}\n\n{user}"
        if json_mode:
            prompt += "\n\nRespond with valid JSON only."
        res = self._gemini_client().models.generate_content(
            model=self.settings.gemini_model,
            contents=prompt,
        )
        return res.text or ""

    def complete_json(self, system: str, user: str, *, smart: bool = False) -> dict[str, Any]:
        raw = (
            self.complete_smart(system, user, json_mode=True)
            if smart
            else self.complete_fast(system, user, json_mode=True)
        )
        return parse_json_object(raw)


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


_llm: LLMRouter | None = None


def get_llm() -> LLMRouter:
    global _llm
    if _llm is None:
        _llm = LLMRouter()
    return _llm
