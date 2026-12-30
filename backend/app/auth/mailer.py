"""Plain-text account mail over SMTP. Local mode without SMTP prints to the log.

Callers: app.auth.routes, tests via enable_test_outbox.
API: signup, resend, forgot, password change.
Links are built from ZAPPLY_PUBLIC_URL, never from the Host header.
User instruction: "For auth we will go with email/pass + verify, google auth."
"""

from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.config import get_settings

log = logging.getLogger("zapply.mail")
_pending: set[asyncio.Task[None]] = set()
_test_outbox: list[dict[str, str]] | None = None


def enable_test_outbox() -> list[dict[str, str]]:
    global _test_outbox
    _test_outbox = []
    return _test_outbox


def disable_test_outbox() -> None:
    global _test_outbox
    _test_outbox = None


def _send_sync(to: str, subject: str, body: str) -> None:
    settings = get_settings()
    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    context = ssl.create_default_context()
    if settings.smtp_port == 465:
        with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, context=context, timeout=15) as smtp:
            _login_and_send(smtp, message)
        return
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
        if settings.smtp_starttls:
            smtp.starttls(context=context)
        _login_and_send(smtp, message)


def _login_and_send(smtp: smtplib.SMTP, message: EmailMessage) -> None:
    settings = get_settings()
    if settings.smtp_user:
        smtp.login(settings.smtp_user, settings.smtp_password)
    smtp.send_message(message)


async def _deliver(to: str, subject: str, body: str) -> None:
    settings = get_settings()
    if not settings.smtp_enabled:
        if settings.zapply_hosted:
            log.error("SMTP is not configured; dropped %r mail.", subject)
            return
        log.warning("DEV MAIL to %s | %s\n%s", to, subject, body)
        return
    for attempt in range(2):
        try:
            await asyncio.to_thread(_send_sync, to, subject, body)
            return
        except (OSError, smtplib.SMTPException) as exc:
            if attempt == 0:
                await asyncio.sleep(1.5)
                continue
            log.error("Mail %r failed: %s", subject, type(exc).__name__)


def send(to: str, subject: str, body: str) -> None:
    if _test_outbox is not None:
        _test_outbox.append({"to": to, "subject": subject, "body": body})
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        asyncio.run(_deliver(to, subject, body))
        return
    task = loop.create_task(_deliver(to, subject, body))
    _pending.add(task)
    task.add_done_callback(_pending.discard)


async def drain(timeout: float = 5.0) -> None:
    if not _pending:
        return
    done, pending = await asyncio.wait(list(_pending), timeout=timeout)
    _ = done
    for task in pending:
        task.cancel()


def link(path: str, token: str) -> str:
    return f"{get_settings().zapply_public_url.rstrip('/')}{path}#token={token}"


def verify_email(to: str, token: str) -> None:
    send(
        to,
        "Confirm your Zapply email",
        "Open this link to confirm your email and sign in. It expires in 24 hours.\n\n"
        f"{link('/verify', token)}\n\nIf you did not sign up, ignore this message.",
    )


def signup_exists(to: str) -> None:
    public = get_settings().zapply_public_url.rstrip("/")
    send(
        to,
        "Someone tried to sign up with your email",
        "An account with this email already exists. If that was you, sign in or reset your password:\n\n"
        f"{public}/forgot\n\nIf it was not you, you can ignore this message.",
    )


def reset_password(to: str, token: str) -> None:
    send(
        to,
        "Reset your Zapply password",
        "Open this link to choose a new password. It expires in 30 minutes and works once.\n\n"
        f"{link('/reset', token)}\n\nIf you did not ask for this, ignore this message. Your password is unchanged.",
    )


def password_changed(to: str) -> None:
    public = get_settings().zapply_public_url.rstrip("/")
    send(
        to,
        "Your Zapply password changed",
        "Your password was just changed and other sessions were signed out.\n\n"
        f"If this was not you, reset it now: {public}/forgot",
    )
