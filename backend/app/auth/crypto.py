"""Fernet encryption for per-user LLM keys.

Callers: app.llm.router, app.auth.claim.
Schema: user_llm.groq_key_enc, user_llm.gemini_key_enc.
User instruction: per-user encrypted Groq/Gemini keys.
"""

from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from app.config import get_settings


def _fernet() -> Fernet:
    secret = get_settings().resolved_secret.encode()
    digest = hashlib.sha256(b"zapply-llm-v1:" + secret).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt_secret(token: str | None) -> str:
    if not token:
        return ""
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        return ""
