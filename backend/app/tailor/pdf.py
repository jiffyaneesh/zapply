from __future__ import annotations

from pathlib import Path

from fpdf import FPDF
from fpdf.enums import XPos, YPos

from app.config import get_settings
from app.profile.schema import Profile

_ACCENT_RGB: dict[str, tuple[int, int, int]] = {
    "slate": (51, 65, 85),
    "blue": (29, 78, 216),
    "teal": (15, 118, 110),
    "charcoal": (24, 24, 27),
}

_FONT_MAP: dict[str, str] = {
    "helvetica": "Helvetica",
    "times": "Times",
    "courier": "Courier",
}

_VALID_SECTIONS = ("summary", "experience", "skills", "education")


_PUNCT_TRANS = str.maketrans(
    {
        "\u2014": " - ",
        "\u2013": " - ",
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2022": "-",
        "\u00a0": " ",
    }
)


def _safe(text: str) -> str:
    return (text or "").translate(_PUNCT_TRANS).encode("latin-1", "replace").decode("latin-1")


def _normalized_sections(order: list[str]) -> list[str]:
    seen: list[str] = []
    for s in order:
        key = s.strip().lower()
        if key in _VALID_SECTIONS and key not in seen:
            seen.append(key)
    for key in _VALID_SECTIONS:
        if key not in seen:
            seen.append(key)
    return seen


def render_resume_pdf(profile: Profile, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    cv = profile.cv_style
    template = cv.template
    font_name = _FONT_MAP.get(cv.font, "Helvetica")
    ar, ag, ab = _ACCENT_RGB.get(cv.accent_color, _ACCENT_RGB["slate"])

    if template == "compact" or cv.density == "compact":
        margin = 11.5
        body_size = 9.0
        line_h = 4.3
        sec_gap = 2.6
        name_size = 14.5
    elif cv.density == "spacious":
        margin = 18.0
        body_size = 10.5
        line_h = 5.4
        sec_gap = 4.5
        name_size = 17.0
    else:
        margin = 15.0
        body_size = 10.0
        line_h = 4.9
        sec_gap = 3.6
        name_size = 16.0

    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=margin)
    pdf.set_margins(margin, margin, margin)
    pdf.add_page()

    # Executive template opens with a clean full-width accent band at top
    if template == "executive":
        pdf.set_fill_color(ar, ag, ab)
        pdf.rect(0, 0, pdf.w, 4.5, style="F")
        pdf.set_y(margin + 1.5)

    def write(
        text: str,
        *,
        size: float = body_size,
        style: str = "",
        h: float = line_h,
        align: str = "L",
        rgb: tuple[int, int, int] = (24, 24, 27),
    ) -> None:
        pdf.set_text_color(*rgb)
        pdf.set_font(font_name, style, size)
        pdf.multi_cell(0, h, _safe(text), align=align, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    full_name = f"{profile.personal.first_name} {profile.personal.last_name}".strip() or "Candidate"
    header_align = "C" if template == "classic" else "L"
    name_color = (ar, ag, ab) if template in {"modern", "executive"} else (18, 18, 22)

    write(full_name, size=name_size, style="B", h=7.5 if template != "compact" else 6.2, align=header_align, rgb=name_color)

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
            profile.personal.website,
        ]
        if x
    )
    if contact:
        write(contact, size=max(8.5, body_size - 0.8), h=line_h * 0.9, align=header_align, rgb=(82, 82, 91))

    if profile.headline:
        pdf.ln(1.2)
        write(
            profile.headline,
            size=body_size + 0.6,
            style="I" if template != "executive" else "B",
            align=header_align,
            rgb=(51, 65, 85),
        )

    if template == "modern":
        pdf.ln(1.5)
        y = pdf.get_y()
        pdf.set_draw_color(ar, ag, ab)
        pdf.set_line_width(0.55)
        pdf.line(margin, y, pdf.w - margin, y)
        pdf.set_line_width(0.2)

    def section(title: str) -> None:
        pdf.ln(sec_gap)
        label = title.upper() if template in {"modern", "executive", "compact"} else title
        sec_color = (ar, ag, ab) if template in {"modern", "executive"} else (24, 24, 27)
        write(label, size=body_size + 1.0, style="B", h=line_h + 1.0, rgb=sec_color)
        y = pdf.get_y()
        if template == "classic":
            pdf.set_draw_color(90, 90, 95)
            pdf.line(margin, y, pdf.w - margin, y)
        elif template == "executive":
            pdf.set_draw_color(ar, ag, ab)
            pdf.set_line_width(0.45)
            pdf.line(margin, y, margin + 24, y)
            pdf.set_draw_color(210, 214, 220)
            pdf.set_line_width(0.2)
            pdf.line(margin + 24, y, pdf.w - margin, y)
        else:
            pdf.set_draw_color(205, 212, 220)
            pdf.line(margin, y, pdf.w - margin, y)
        pdf.ln(2.0 if template != "compact" else 1.2)

    def render_summary() -> None:
        if not profile.summary:
            return
        section("Summary")
        write(profile.summary)

    def render_skills() -> None:
        if not profile.skills:
            return
        section("Skills")
        sep = "  ·  " if template in {"modern", "executive"} else ", "
        write(sep.join(profile.skills))

    def render_experience() -> None:
        if not profile.work_experience:
            return
        section("Experience")
        for w in profile.work_experience:
            heading = f"{w.title} — {w.company}".strip(" —")
            dates = " – ".join(x for x in [w.start_date, w.end_date] if x)
            if w.location:
                dates = f"{dates}  |  {w.location}" if dates else w.location
            if template == "executive" and dates:
                pdf.set_text_color(24, 24, 27)
                pdf.set_font(font_name, "B", body_size)
                left_w = (pdf.w - 2 * margin) * 0.68
                right_w = (pdf.w - 2 * margin) - left_w
                pdf.cell(left_w, line_h, _safe(heading), new_x=XPos.RIGHT, new_y=YPos.TOP)
                pdf.set_text_color(100, 116, 139)
                pdf.set_font(font_name, "", max(8.5, body_size - 1.0))
                pdf.cell(right_w, line_h, _safe(dates), align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            else:
                write(heading, style="B")
                if dates:
                    write(dates, size=max(8.5, body_size - 1.0), h=line_h * 0.85, rgb=(100, 116, 139))
            for b in w.bullets:
                write(f"- {b}")
            pdf.ln(1.6 if template != "compact" else 0.9)

    def render_education() -> None:
        if not profile.education:
            return
        section("Education")
        for e in profile.education:
            write(" — ".join(x for x in [e.degree, e.field, e.school] if x), style="B")
            dates = " – ".join(x for x in [e.start_date, e.end_date] if x)
            if dates:
                write(dates, size=max(8.5, body_size - 1.0), h=line_h * 0.85, rgb=(100, 116, 139))

    renderers = {
        "summary": render_summary,
        "experience": render_experience,
        "skills": render_skills,
        "education": render_education,
    }
    for sec in _normalized_sections(cv.section_order):
        renderers[sec]()

    pdf.output(str(dest))
    return dest


def tailor_pdf_path(job_id: int) -> Path:
    settings = get_settings()
    return settings.database_path.parent / "tailors" / f"job_{job_id}.pdf"


def preview_pdf_path() -> Path:
    settings = get_settings()
    return settings.database_path.parent / "tailors" / "master_preview.pdf"
