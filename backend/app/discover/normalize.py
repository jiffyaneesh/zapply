from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any


@dataclass
class NormalizedJob:
    external_id: str
    ats: str
    company: str
    title: str
    location: str
    remote: bool
    url: str
    apply_url: str
    description: str
    raw: dict[str, Any]

    def to_row(self) -> dict[str, Any]:
        d = asdict(self)
        d["raw"] = self.raw
        return d


def strip_html(html: str) -> str:
    if not html:
        return ""
    try:
        from bs4 import BeautifulSoup

        return BeautifulSoup(html, "lxml").get_text("\n", strip=True)
    except Exception:
        return html


def looks_remote(location: str, *flags: Any) -> bool:
    for f in flags:
        if f is True or (isinstance(f, str) and f.lower() in {"remote", "hybrid"}):
            return True
    loc = (location or "").lower()
    return "remote" in loc or "anywhere" in loc
