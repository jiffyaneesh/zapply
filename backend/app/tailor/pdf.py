from __future__ import annotations

from pathlib import Path

from fpdf import FPDF
from fpdf.enums import XPos, YPos

from app.config import get_settings
from app.profile.schema import Profile


def _safe(text: str) -> str:
    return (text or "").encode("latin-1", "replace").decode("latin-1")


def render_resume_pdf(profile: Profile, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=16)
    pdf.add_page()
    pdf.set_margins(16, 16, 16)

    def write(text: str, *, size: int = 10, style: str = "", h: float = 5) -> None:
        pdf.set_font("Helvetica", style, size)
        pdf.multi_cell(0, h, _safe(text), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    write(
        f"{profile.personal.first_name} {profile.personal.last_name}".strip() or "Candidate",
        size=16,
        style="B",
        h=8,
    )

    contact = " | ".join(
        x
        for x in [
            profile.personal.email,
            profile.personal.phone,
            ", ".join(
                p for p in [profile.personal.city, profile.personal.state, profile.personal.country] if p
            ),
            profile.personal.linkedin_url,
            profile.personal.github_url,
        ]
        if x
    )
    if contact:
        write(contact, size=10)

    if profile.headline:
        pdf.ln(2)
        write(profile.headline, size=11, style="I")

    def section(title: str) -> None:
        pdf.ln(4)
        write(title, size=12, style="B", h=7)
        y = pdf.get_y()
        pdf.set_draw_color(60, 60, 60)
        pdf.line(16, y, pdf.w - 16, y)
        pdf.ln(3)

    if profile.summary:
        section("Summary")
        write(profile.summary)

    if profile.skills:
        section("Skills")
        write(", ".join(profile.skills))

    if profile.work_experience:
        section("Experience")
        for w in profile.work_experience:
            write(f"{w.title} - {w.company}".strip(" -"), style="B")
            dates = " - ".join(x for x in [w.start_date, w.end_date] if x)
            if dates:
                write(dates, size=9, h=4)
            for b in w.bullets:
                write(f"- {b}")
            pdf.ln(2)

    if profile.education:
        section("Education")
        for e in profile.education:
            write(" - ".join(x for x in [e.degree, e.field, e.school] if x), style="B")
            dates = " - ".join(x for x in [e.start_date, e.end_date] if x)
            if dates:
                write(dates, size=9, h=4)

    pdf.output(str(dest))
    return dest


def tailor_pdf_path(job_id: int) -> Path:
    settings = get_settings()
    return settings.database_path.parent / "tailors" / f"job_{job_id}.pdf"
