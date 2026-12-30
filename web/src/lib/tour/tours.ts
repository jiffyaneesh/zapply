import type { NavView } from '@/workbench/types'
import type { ScreenTour } from './types'

export const SCREEN_TOURS: Record<NavView, ScreenTour> = {
  workbench: {
    id: 'workbench',
    label: 'Roles workbench',
    steps: [
      {
        id: 'wb-intro',
        title: 'Zapply Workbench',
        description:
          'Triage roles on the left, inspect match, fill plan, tailored resume and AI trace on the right. Every highlighted control stays clickable during this guide.',
      },
      {
        id: 'wb-queue',
        selector: '[data-tour="queue-search"]',
        title: 'Search, crawl & score',
        description:
          'Filter roles instantly, crawl fresh boards, or run batch match scoring across unscored roles.',
        side: 'right',
        align: 'start',
        effect: 'pulse',
      },
      {
        id: 'wb-filters',
        selector: '[data-tour="queue-filters"]',
        title: 'Quick filters',
        description:
          'Slice by Remote, match threshold, ATS board, sort order, and tailoring strictness.',
        side: 'right',
        align: 'start',
        effect: 'wiggle',
        action: 'Tip: use J / K to move down and up the queue.',
      },
      {
        id: 'wb-focus-actions',
        selector: '[data-tour="focus-actions"]',
        title: 'Prep, tailor or pass',
        description:
          'Run Prep & fill (E) to inspect every ATS field before submitting, Tailor (T) to rewrite resume & letter, or Pass (X) to archive.',
        side: 'bottom',
        align: 'start',
        effect: 'bounce',
      },
      {
        id: 'wb-segments',
        selector: '[data-tour="role-segments"]',
        title: 'Inspect every artifact',
        description:
          'Switch between Match, Fill plan, Resume diff, Cover letter, and Trace with keys 1–5.',
        side: 'bottom',
        align: 'start',
        effect: 'wiggle',
      },
      {
        id: 'wb-timeline',
        selector: '[data-tour="timeline-toggle"]',
        title: 'Live agent timeline',
        description:
          'Toggle the right-hand supervision rail (]) to audit every LLM call, provider, latency, and fallback.',
        side: 'right',
        align: 'end',
        effect: 'pulse',
      },
      {
        id: 'wb-guide',
        selector: '[data-tour="guide-toggle"]',
        title: 'Replay anytime',
        description:
          'Toggle this compass icon whenever you want a walkthrough of the current screen.',
        side: 'right',
        align: 'end',
        effect: 'bounce',
      },
    ],
  },
  batch: {
    id: 'batch',
    label: 'Batch operations',
    steps: [
      {
        id: 'bt-intro',
        title: 'Two-step batch safety',
        description:
          'Fill runs form preparation without submitting. Submit only sends applications you have reviewed and approved.',
      },
      {
        id: 'bt-fill',
        selector: '[data-tour="batch-fill"]',
        title: '1. Batch fill',
        description:
          'Pick scored roles to prepare forms sequentially. Zapply pauses if a required answer is missing.',
        side: 'right',
        align: 'start',
        pointer: false,
      },
      {
        id: 'bt-submit',
        selector: '[data-tour="batch-submit"]',
        title: '2. Batch submit',
        description:
          'Check each form screenshot, select approved roles, and confirm in the dialog before anything is sent.',
        side: 'left',
        align: 'start',
        pointer: false,
      },
    ],
  },
  profile: {
    id: 'profile',
    label: 'Profile & style',
    steps: [
      {
        id: 'pf-intro',
        title: 'Single source of truth',
        description:
          'Zapply only ever fills and tailors from facts stored here — never invented claims.',
      },
      {
        id: 'pf-tabs',
        selector: '[data-tour="profile-tabs"]',
        title: 'Profile sections',
        description:
          'Configure verified facts, work history, cover-letter voice, CV layout, AI provider keys, or import a resume.',
        side: 'bottom',
        align: 'start',
        effect: 'wiggle',
      },
      {
        id: 'pf-actions',
        selector: '[data-tour="profile-actions"]',
        title: 'Preview & save',
        description:
          'Preview your typeset master CV at any time and save changes to update readiness and tailoring.',
        side: 'bottom',
        align: 'end',
        effect: 'bounce',
      },
    ],
  },
  account: {
    id: 'account',
    label: 'Account',
    steps: [
      {
        id: 'ac-intro',
        title: 'Your desk, your sessions',
        description:
          'Change the name on this account, rotate the password, and sign out other browsers. Deleting the account removes this desk only.',
      },
    ],
  },
  timeline: {
    id: 'timeline',
    label: 'Agent timeline',
    steps: [
      {
        id: 'tl-intro',
        title: 'Full AI traceability',
        description:
          'Every scoring, tailoring, and form-filling step is logged with its provider, model, latency, and rationale.',
      },
    ],
  },
}
