from __future__ import annotations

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


class Profile(BaseModel):
    personal: PersonalInfo = Field(default_factory=PersonalInfo)
    headline: str = ""
    summary: str = ""
    skills: list[str] = Field(default_factory=list)
    work_experience: list[WorkExperience] = Field(default_factory=list)
    education: list[Education] = Field(default_factory=list)
    preferences: Preferences = Field(default_factory=Preferences)
    answer_bank: dict[str, str] = Field(default_factory=dict)
    raw_resume_text: str = ""


def empty_profile() -> Profile:
    return Profile()
