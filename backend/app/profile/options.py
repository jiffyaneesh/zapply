"""Canonical option lists for profile dropdowns and form matching.

Keep these in one place so the API schema endpoint and mapping rules stay aligned.
"""

from __future__ import annotations

COUNTRIES = [
    "United States",
    "Canada",
    "United Kingdom",
    "India",
    "Germany",
    "Australia",
    "Singapore",
    "Netherlands",
    "Ireland",
    "Other",
]

US_STATES = [
    "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA",
    "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD",
    "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ",
    "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC",
    "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC",
]

REFERRAL_SOURCES = [
    "LinkedIn",
    "Company website",
    "Indeed",
    "Glassdoor",
    "Referral",
    "University / career fair",
    "Recruiter outreach",
    "Other",
]

DEGREES = [
    "High School",
    "Associate",
    "BS",
    "BA",
    "BEng",
    "MS",
    "MA",
    "MBA",
    "MEng",
    "PhD",
    "Bootcamp",
    "Other",
]

YES_NO = ["Yes", "No"]
