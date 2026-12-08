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

COVER_LETTER_POLICIES = [
    {"value": "auto", "label": "Auto (write only when role benefits or asks)"},
    {"value": "always", "label": "Always write a tailored letter"},
    {"value": "never", "label": "Never write a cover letter"},
]

WRITING_TONES = [
    "Direct, crisp, technical",
    "Warm, conversational, product-minded",
    "Executive, strategic, outcome-led",
    "First-principles builder, understated",
    "Formal, structured, traditional",
]

LETTER_LENGTHS = [
    {"value": "short", "label": "Short (120–180 words)"},
    {"value": "medium", "label": "Medium (200–280 words)"},
    {"value": "detailed", "label": "Detailed (300–400 words)"},
]

CV_TEMPLATES = [
    {"value": "modern", "label": "Modern", "blurb": "Clean left header, subtle accent dividers, scannable hierarchy"},
    {"value": "classic", "label": "Classic", "blurb": "Centered traditional layout with crisp horizontal rules"},
    {"value": "compact", "label": "Compact", "blurb": "Tight margins and line height built to fit dense 1-page resumes"},
    {"value": "executive", "label": "Executive", "blurb": "Bold accent top stripe, prominent summary, right-aligned dates"},
]

CV_FONTS = [
    {"value": "helvetica", "label": "Helvetica (Sans-serif)"},
    {"value": "times", "label": "Times (Serif)"},
    {"value": "courier", "label": "Courier (Monospace)"},
]

CV_ACCENTS = [
    {"value": "slate", "label": "Slate", "hex": "#334155"},
    {"value": "blue", "label": "Cobalt Blue", "hex": "#1d4ed8"},
    {"value": "teal", "label": "Deep Teal", "hex": "#0f766e"},
    {"value": "charcoal", "label": "Charcoal", "hex": "#18181b"},
]

CV_DENSITIES = [
    {"value": "compact", "label": "Compact"},
    {"value": "balanced", "label": "Balanced"},
    {"value": "spacious", "label": "Spacious"},
]

CV_SECTIONS = ["summary", "experience", "skills", "education"]

