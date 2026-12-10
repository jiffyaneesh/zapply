# Zapply Design System · v2

> A self-hosted agentic job-application workbench. The product's promise is
> "the agent works, and you see every decision." The interface should make that
> visible at a glance, feel like a calm native app, and never ask the user to hunt
> for what the AI did.

## 1. Principles

1. **One focal point per screen.** Each screen centres on the thing being worked on:
   a role, a resume, or a form. Everything else supports it or stays out of the way.
2. **The agent narrates through state, not text.** Every stage is a visible change on
   the role: a thread draws, a stage name updates, a decision appears in the timeline.
   No chat bubbles, no "Thinking…" copy.
3. **One accent, status-only colour.** Forest is the only accent. Amber, red and
   slate appear only on status (review needed, failed, queued). Never on decoration.
4. **Blocks live on the thing that's blocked.** A missing phone number is shown in the
   fill plan, not in a global banner. A failed form shows on that role's row.
5. **Progressive disclosure, always.** Show the decision, the evidence on demand, and
   the raw trace last. Nothing is shown twice.
6. **Provenance before submit.** Before any submit, every field shows its source:
   profile, answer bank, AI draft, or missing. The user approves a plan, not a black box.
7. **Motion has a job.** Animate only real state changes. Idle is still. Respect
   `prefers-reduced-motion`.

## 2. Color

| Token              | Light                      | Dark                    | Use                                                        |
| ------------------ | -------------------------- | ----------------------- | ---------------------------------------------------------- |
| `--paper`          | `#F5F4EF`                  | `#0E1210`               | App background                                             |
| `--surface`        | `#FFFFFF` (72%, blur 24px) | `#161B18`               | Panels, cards                                              |
| `--surface-raised` | `#FFFFFF`                  | `#1D2420`               | Inspector sheet, letter sheet                              |
| `--ink`            | `#14201A`                  | `#EDF2EE`               | Primary text                                               |
| `--ink-2`          | `#5B6B62`                  | `#9AAA A0`              | Secondary text                                             |
| `--ink-3`          | `#94A097`                  | `#5F6E65`               | Meta, timestamps                                           |
| `--line`           | `rgba(20,32,26,.08)`       | `rgba(255,255,255,.07)` | Hairlines                                                  |
| `--forest`         | `#1F6B4A`                  | `#5FD39A`               | **The** accent: primary action, active stage, agent thread |
| `--forest-soft`    | `#E3F1EA`                  | `#1B2D24`               | Accent wash, selected row                                  |
| `--amber`          | `#B7791F`                  | `#E3B25A`               | Needs you (review, missing input)                          |
| `--red`            | `#B3413A`                  | `#E8786F`               | Failed, blocked by safety rule                             |
| `--slate`          | `#6B7A8F`                  | `#8A98AB`               | Queued, idle                                               |

Rules:

- Match score: ≥75 forest, 60–74 ink, <60 ink-3. Never a rainbow.
- Source provenance chips use neutral ink with a small glyph, not colour:
  `profile` ◦ `answer bank` ▪ `AI draft` ✦ `missing` ○.
- Company avatars: neutral monogram on `--surface-raised`. No brand colours.

## 3. Typography

- **UI:** Inter 400/500/600. Headings 600, tracking −0.025em.
- **Data:** JetBrains Mono for scores, IDs, latencies, trace JSON only.
- **Letters and resumes:** Newsreader for rendered documents only, so the cover
  letter reads like a letter. UI text never uses it.
- Scale: 12 / 13 / 15 / 17 / 22 / 28. Nothing else.
- Prose max 68ch.

## 4. Space and shape

- 4px grid. Use 8 / 12 / 16 / 24 / 32 / 48.
- Radii: 10 controls, 14 cards, 20 sheets, 999 pills.
- Depth is glass, not shadow: `backdrop-filter: blur(24px) saturate(1.4)`, a 1px
  inner highlight, and a 1px outer ring at 8% ink.
- Rows 64px. Never more than ~8 visible rows before a "show more" action.

## 5. Layout: the Workbench

Three regions. The centre always holds the focal item.

```
┌──┬──────────────────┬───────────────────────────────────────┬────────────┐
│  │ Queue            │ Focus                                 │ Agent      │
│ N│  search          │  role header · primary action         │ timeline   │
│ a│  row             │  ── stage track (live) ──             │  stage ✓   │
│ v│  row             │  Match · Fill plan · Resume · Letter  │  stage ◐   │
│  │  row             │  (sections, one open at a time)       │  stage ○   │
└──┴──────────────────┴───────────────────────────────────────┴────────────┘
```

- **Nav rail (64px):** icons, tooltips, badges only for things that need the user.
- **Queue (340px):** rows, not cards. One line of state per row.
- **Focus (flex):** the selected role. Sticky header with one primary action. Below
  it, a live stage track, then a segmented control: _Match · Fill plan · Resume ·
  Letter · Trace_. One segment is open at a time.
- **Agent timeline (300px, collapsible):** the chronological record for the active
  role first, then the queue. Each entry is a stage with provider, latency, and a
  one-sentence reason. Expandable to inputs and outputs.
- **Mobile (<900px):** queue full screen, focus as a drag-to-dismiss sheet, timeline as
  a third tab. The bottom bar holds the same nav items.

### 5.1 First run

When the profile is incomplete or no keys are set, the Queue shows a three-step
checklist instead of an empty list: _Keys → Profile → Crawl._ Each step completes
in place and advances automatically.

## 6. Components

### 6.1 Role row

64px. Score ring 28px. Title, company, one meta line. One state chip on the right
using real stage names ("Tailored", "Fill blocked: phone", "Ready to submit").
Selection is a 2px forest edge, not a box.

### 6.2 Stage track (the signature element)

Five stages: **Scored → Tailored → Reviewed → Filled → Submitted**.

- Completed: filled forest dot, connecting line draws left-to-right (360ms) on completion.
- Active: forest ring that breathes once per stage change, then holds still.
- Blocked: amber dot with the blocking reason as a one-line caption beneath it.
- Failed: red dot with the error and a _Retry_ action.
  Driven only by real `applications.status` and trace events. Never animated while idle.

### 6.3 Agent thread

A 2px line under the active role row travels left-to-right only while a trace event
is in flight (1.6s loop, transform only). It stops and solidifies on completion. The
row's state chip shows the real stage name from the trace. Provider dots appear next
to the monogram during LLM calls, with the provider in the tooltip.

### 6.4 Match section

Score ring 56px with the number in mono. Below it, _aligned_ and _gap_ signals as
two columns of chips, each with the evidence sentence on hover. A single line
explains the verdict: "Strong on Python and FastAPI; no Go experience listed."

### 6.5 Fill plan (new, central to trust)

A table, one row per form field:
`Question · Answer · Source · Status`

- Source uses provenance chips from §2.
- Status is ✓ filled, ○ missing, ✦ draft to review.
- Missing rows expand inline to show a single input or a dropdown from the form's
  real options. Saving the answer refills the plan in place with a short diff
  ("3 fields changed").
- The plan lives in the Focus area; nothing is shown in a global banner.
- Submit sits below the plan, not in the header, so the user reviews before they can act.

### 6.6 Resume and letter (rendered, not text)

- Resume shows the rendered CV page at 60% scale, with changed sections outlined in
  forest. Clicking a change opens a side-by-side diff: before (ink-2, red 8% wash),
  after (ink, green 8% wash), and the AI's reason as a quiet line with a ✦ glyph.
- Changes are accepted or rejected individually.
- The cover letter renders on a `--surface-raised` sheet in Newsreader, max 68ch,
  with a _Why this letter_ line above it stating the policy decision in one sentence.

### 6.7 Decision trail

A vertical timeline inside the _Trace_ segment. Each node: stage, decision, the
evidence, the alternative rejected, provider and model, latency. Fallbacks render
as an amber node with the original error. Nothing is hidden behind a drawer.

### 6.8 Submit gate

A full-width bar at the foot of the Fill plan. Forest filled. 600ms press-and-hold to
confirm. Shows the approval code and the count of filled fields and their sources
before the hold starts. Never a plain button.

### 6.9 Command palette

⌘K, centred, 560px, glass. Groups: Roles, Actions, Navigation. Each action shows its
shortcut. Shortcuts are also shown as a faint hint on the matching button, so the
keyboard path is discoverable.

### 6.10 Empty and setup states

One sentence, one action, one quiet illustration built from the product's own shapes
(a ring, a line, a monogram). No stock art, no emoji.

### 6.11 Toasts

Bottom-centre desktop, top on mobile. Max 3. Auto-dismiss at 4s. Errors persist and
link to the trace entry that caused them.

## 7. Motion

| Interaction     | Duration    | Easing                     | Notes                        |
| --------------- | ----------- | -------------------------- | ---------------------------- |
| Hover, press    | 120ms       | `cubic-bezier(.2,.7,.2,1)` | Press scales 0.985           |
| Focus change    | 220ms       | `cubic-bezier(.2,.8,.2,1)` | Crossfade, 6px slide         |
| Stage complete  | 360ms       | `cubic-bezier(.4,0,.2,1)`  | Line draws, dot fills        |
| Score ring fill | 300ms       | ease-out                   | Once per mount               |
| Agent thread    | 1600ms loop | linear                     | Transform only               |
| Row reorder     | 220ms       | FLIP                       | Layout transitions, no jumps |

Animate only `transform` and `opacity`. No bounce, no spring on data. Reduced motion
replaces loops with static states and transitions with 0ms cuts.

## 8. Content voice

- Sentence case. No exclamation marks.
- Actions are verbs: "Tailor resume", "Fill form", "Submit".
- The agent states facts with a source: "Scored 92%: Python and FastAPI match."
- Errors say what happened and the next step: "Greenhouse rejected the phone field
  format. Edit the phone in Profile, then refill."

## 9. Accessibility

- WCAG AA colour pairs. Status is never colour-only: every chip carries text.
- Full keyboard path: J/K queue, Enter open, E prep, T tailor, X pass, ⌘K palette.
- `aria-live="polite"` for the timeline, `assertive` for errors.
- 2px forest focus ring, never removed.
- 44px touch targets on mobile.

## 10. Anti-patterns

- Global banners for per-role problems.
- Coloured accents beyond forest and status.
- Spinners. Use skeletons shaped like the real row or section.
- Motion that isn't tied to a trace event or status change.
- Vanity counters. Every number on screen must change a decision.
- Cards inside cards. Shadows stacked on shadows.
- Emoji as icons. Lucide, 1.5px stroke.
- Drawers that hide the decision trail.
