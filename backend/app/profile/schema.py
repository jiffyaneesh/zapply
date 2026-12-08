from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class PersonalInfo(BaseModel):
    first_name: str = ""
    last_name: str = ""
    email: str = ""
    phone: str = ""
    city: str = ""
    state: str = ""
    country: str = "United States"
    linkedin_url: str = ""
    github_url: str = ""
    website: str = ""
    address: str = ""
    zip_code: str = ""
    current_company: str = ""
    current_title: str = ""
    referral_source: str = ""
    # Automation defaults for recurring ATS questions.
    earliest_start: str = ""
    portfolio_password: str = "N/A"
    open_to_hybrid_office: bool | None = None


class WorkExperience(BaseModel):
    company: str = ""
    title: str = ""
    start_date: str = ""
    end_date: str = ""
    location: str = ""
    bullets: list[str] = Field(default_factory=list)


class Education(BaseModel):
    school: str = ""
    degree: str = ""
    field: str = ""
    start_date: str = ""
    end_date: str = ""


class Preferences(BaseModel):
    titles: list[str] = Field(default_factory=list)
    locations: list[str] = Field(default_factory=list)
    remote_ok: bool = True
    min_salary: int | None = None
    work_authorized_us: bool = True
    needs_sponsorship: bool = False
    keywords_include: list[str] = Field(default_factory=list)
    keywords_exclude: list[str] = Field(default_factory=list)
    min_match_score: int = 60


class WritingStyle(BaseModel):
    """User-defined voice & rules for cover letters and open-ended ATS answers."""

    cover_letter_policy: Literal["auto", "always", "never"] = "auto"
    tone: str = "Direct, crisp, technical"
    length: Literal["short", "medium", "detailed"] = "short"
    structure: str = "Hook -> 2 concrete proof points -> Why this team -> Clean close"
    themes: list[str] = Field(default_factory=list)
    avoid_phrases: list[str] = Field(
        default_factory=lambda: ["passionate about", "thrilled to apply", "synergy", "hit the ground running"]
    )
    custom_instructions: str = ""
    sample_letter: str = ""


class CvStyle(BaseModel):
    """User-defined visual layout and bullet-writing rules for tailored CVs."""

    template: Literal["modern", "classic", "compact", "executive"] = "modern"
    font: Literal["helvetica", "times", "courier"] = "helvetica"
    accent_color: Literal["slate", "blue", "teal", "charcoal"] = "slate"
    density: Literal["compact", "balanced", "spacious"] = "balanced"
    bullet_style: str = "Action verb + measurable outcome + tech stack"
    max_bullets_per_role: int = Field(default=4, ge=1, le=10)
    section_order: list[str] = Field(
        default_factory=lambda: ["summary", "experience", "skills", "education"]
    )
    custom_instructions: str = ""


class Profile(BaseModel):
    personal: PersonalInfo = Field(default_factory=PersonalInfo)
    headline: str = ""
    summary: str = ""
    skills: list[str] = Field(default_factory=list)
    work_experience: list[WorkExperience] = Field(default_factory=list)
    education: list[Education] = Field(default_factory=list)
    preferences: Preferences = Field(default_factory=Preferences)
    writing_style: WritingStyle = Field(default_factory=WritingStyle)
    cv_style: CvStyle = Field(default_factory=CvStyle)
    answer_bank: dict[str, str] = Field(default_factory=dict)
    raw_resume_text: str = ""


def empty_profile() -> Profile:
    return Profile()
