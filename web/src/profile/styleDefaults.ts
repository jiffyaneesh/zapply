import type { CvStyle, ProfileSchemaOptions, WritingStyle } from '../api'

export const DEFAULT_WRITING_STYLE: WritingStyle = {
  cover_letter_policy: 'auto',
  tone: 'Direct, crisp, technical',
  length: 'short',
  structure: 'Hook -> 2 concrete proof points -> Why this team -> Clean close',
  themes: [],
  avoid_phrases: ['passionate about', 'thrilled to apply', 'synergy'],
  custom_instructions: '',
  sample_letter: '',
}

export const DEFAULT_SECTION_ORDER = ['summary', 'experience', 'skills', 'education']

export const DEFAULT_CV_STYLE: CvStyle = {
  template: 'modern',
  font: 'helvetica',
  accent_color: 'slate',
  density: 'balanced',
  bullet_style: 'Action verb + measurable outcome + tech stack',
  max_bullets_per_role: 4,
  section_order: DEFAULT_SECTION_ORDER,
  custom_instructions: '',
}

type Options = ProfileSchemaOptions | null

export const letterPolicies = (o: Options) =>
  o?.cover_letter_policies || [
    { value: 'auto' as const, label: 'Only when the role benefits or asks for one' },
    { value: 'always' as const, label: 'Always write a tailored letter' },
    { value: 'never' as const, label: 'Never write a cover letter' },
  ]

export const letterLengths = (o: Options) =>
  o?.letter_lengths || [
    { value: 'short' as const, label: 'Short (120–180 words)' },
    { value: 'medium' as const, label: 'Medium (200–280 words)' },
    { value: 'detailed' as const, label: 'Detailed (300–400 words)' },
  ]

export const cvTemplates = (o: Options) =>
  o?.cv_templates || [
    { value: 'modern' as const, label: 'Modern', blurb: 'Clean left header, accent rules, scannable hierarchy' },
    { value: 'classic' as const, label: 'Classic', blurb: 'Centered traditional layout with crisp rules' },
    { value: 'compact' as const, label: 'Compact', blurb: 'Tight margins built for dense 1-page resumes' },
    { value: 'executive' as const, label: 'Executive', blurb: 'Bold accent stripe, prominent summary, right dates' },
  ]

export const cvFonts = (o: Options) =>
  o?.cv_fonts || [
    { value: 'helvetica' as const, label: 'Helvetica (Sans-serif)' },
    { value: 'times' as const, label: 'Times (Serif)' },
    { value: 'courier' as const, label: 'Courier (Monospace)' },
  ]

export const cvDensities = (o: Options) =>
  o?.cv_densities || [
    { value: 'compact' as const, label: 'Compact' },
    { value: 'balanced' as const, label: 'Balanced' },
    { value: 'spacious' as const, label: 'Spacious' },
  ]

/** Swatch colours come from the API (they mirror the PDF renderer); offline we show neutral dots. */
export const cvAccents = (o: Options) =>
  o?.cv_accents || [
    { value: 'slate' as const, label: 'Slate', hex: '' },
    { value: 'blue' as const, label: 'Cobalt Blue', hex: '' },
    { value: 'teal' as const, label: 'Deep Teal', hex: '' },
    { value: 'charcoal' as const, label: 'Charcoal', hex: '' },
  ]
