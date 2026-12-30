import type { Profile } from '../api'

export type NavView = 'workbench' | 'batch' | 'profile' | 'timeline' | 'account'
export type RoleSegment = 'match' | 'fill' | 'resume' | 'letter' | 'trace'
export type SortMode = 'match' | 'company'
export type TailorMode = 'off' | 'honest' | 'aggressive'

export function emptyProfile(): Profile {
  return {
    personal: {
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      city: '',
      state: '',
      country: 'United States',
      linkedin_url: '',
      github_url: '',
      website: '',
      address: '',
      zip_code: '',
      current_company: '',
      current_title: '',
      referral_source: '',
      earliest_start: '',
      portfolio_password: 'N/A',
      open_to_hybrid_office: null,
    },
    headline: '',
    summary: '',
    skills: [],
    work_experience: [],
    education: [],
    preferences: {
      titles: [],
      locations: [],
      remote_ok: true,
      min_salary: null,
      work_authorized_us: true,
      needs_sponsorship: false,
      keywords_include: [],
      keywords_exclude: [],
      min_match_score: 60,
    },
    writing_style: {
      cover_letter_policy: 'auto',
      tone: 'Direct, crisp, technical',
      length: 'short',
      structure: 'Hook -> 2 concrete proof points -> Why this team -> Clean close',
      themes: [],
      avoid_phrases: ['passionate about', 'thrilled to apply', 'synergy', 'hit the ground running'],
      custom_instructions: '',
      sample_letter: '',
    },
    cv_style: {
      template: 'modern',
      font: 'helvetica',
      accent_color: 'slate',
      density: 'balanced',
      bullet_style: 'Action verb + measurable outcome + tech stack',
      max_bullets_per_role: 4,
      section_order: ['summary', 'experience', 'skills', 'education'],
      custom_instructions: '',
    },
    answer_bank: {},
    raw_resume_text: '',
  }
}
