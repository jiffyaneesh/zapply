import { type RefObject } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import { ROLE_SCORE, chapterFromProgress, type ChapterId } from './holdMock'

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText, MotionPathPlugin)

type LandingMotionOptions = {
  reduced: boolean
  desktop: boolean
  onChapter: (chapter: ChapterId) => void
  onProgress: (progress: number) => void
  onExplode?: (explode: number) => void
}

export function useLandingMotion(root: RefObject<HTMLElement | null>, options: LandingMotionOptions) {
  const { reduced, desktop, onChapter, onProgress, onExplode } = options

  useGSAP(
    () => {
      const scope = root.current
      if (!scope) return

      if (reduced) {
        onProgress(1)
        onExplode?.(1)
        onChapter('approve')
        return
      }

      if (!desktop) {
        onProgress(0.2)
        onExplode?.(0.35)
        onChapter('discover')
        return
      }

      // 1. Monumental SplitText hero & section reveals
      const splits: SplitText[] = []
      scope.querySelectorAll<HTMLElement>('[data-split]').forEach((heading) => {
        const isHero = heading.id === 'lp-title'
        const split = SplitText.create(heading, {
          type: 'lines, words',
          mask: 'lines',
          linesClass: 'lp-split-line',
          autoSplit: true,
          onSplit(self) {
            return gsap.from(self.words, {
              yPercent: 115,
              opacity: 0,
              duration: isHero ? 0.95 : 0.78,
              stagger: isHero ? 0.035 : 0.025,
              ease: 'power3.out',
              scrollTrigger: isHero
                ? undefined
                : {
                    trigger: heading,
                    start: 'top 86%',
                    once: true,
                  },
            })
          },
        })
        splits.push(split)
      })

      // 2. ZettaJoule-inspired Expanding Video Portal (#thesis)
      const portal = scope.querySelector<HTMLElement>('.lp-portal-frame')
      if (portal) {
        gsap.fromTo(
          portal,
          { scale: 0.84, borderRadius: '20px' },
          {
            scale: 1,
            borderRadius: '4px',
            ease: 'none',
            scrollTrigger: {
              trigger: '.lp-thesis',
              start: 'top 85%',
              end: 'center center',
              scrub: 0.6,
            },
          },
        )
      }

      // 3. Asymmetric Constellation Cards — staggered parallax depths
      scope.querySelectorAll<HTMLElement>('[data-parallax-y]').forEach((card) => {
        const shift = Number(card.dataset.parallaxY ?? '36')
        gsap.fromTo(
          card,
          { y: shift },
          {
            y: -shift,
            ease: 'none',
            scrollTrigger: {
              trigger: card.closest('.lp-constellation') ?? card,
              start: 'top bottom',
              end: 'bottom top',
              scrub: true,
            },
          },
        )
      })

      // Subtle leak / ambient glow parallax
      const leak = scope.querySelector<HTMLElement>('[data-parallax]')
      if (leak) {
        gsap.fromTo(
          leak,
          { yPercent: -10 },
          {
            yPercent: 10,
            ease: 'none',
            scrollTrigger: {
              trigger: leak.parentElement ?? leak,
              start: 'top bottom',
              end: 'bottom top',
              scrub: true,
            },
          },
        )
      }

      // 4. Pinned 5-Stage Exploded Engine (#loop)
      const story = scope.querySelector<HTMLElement>('.lp-story')
      const pin = scope.querySelector<HTMLElement>('.lp-pin')
      if (!story || !pin) return

      const scoreRing = scope.querySelector<SVGCircleElement>('.lp-score-fill')
      const scoreValue = scope.querySelector<HTMLElement>('.lp-score-value')
      const circumference = scoreRing ? Number(scoreRing.dataset.circumference ?? '0') : 0

      const timeline = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: story,
          start: 'top top',
          end: '+=4600',
          pin: pin,
          scrub: 0.4,
          anticipatePin: 1,
          onUpdate(self) {
            onProgress(self.progress)
            onExplode?.(Math.min(1, self.progress * 1.35))
            onChapter(chapterFromProgress(self.progress))
          },
          onRefresh(self) {
            onProgress(self.progress)
            onExplode?.(Math.min(1, self.progress * 1.35))
            onChapter(chapterFromProgress(self.progress))
          },
        },
      })

      timeline
        .addLabel('discover', 0)
        .fromTo(
          '.lp-fly-card',
          { x: 0, y: 0, rotate: -8, autoAlpha: 1 },
          {
            duration: 0.82,
            motionPath: {
              path: [
                { x: 0, y: 0 },
                { x: 72, y: -18 },
                { x: 168, y: 6 },
              ],
              curviness: 1.35,
            },
            rotate: 0,
          },
          0,
        )
        .from('.lp-queue-card', { autoAlpha: 0.35, duration: 0.28, stagger: 0.06 }, 0.08)
        .addLabel('score', 1)
        .to(scoreRing, { strokeDashoffset: circumference * (1 - ROLE_SCORE / 100), duration: 0.72 }, 1.08)
        .to(
          { value: 0 },
          {
            value: ROLE_SCORE,
            duration: 0.72,
            onUpdate() {
              if (scoreValue) scoreValue.textContent = String(Math.round(this.targets()[0].value))
            },
          },
          1.08,
        )
        .from('.lp-score-reason', { autoAlpha: 0, y: 8, duration: 0.22, stagger: 0.08 }, 1.42)
        .addLabel('tailor', 2)
        .fromTo('.lp-diff-sheet', { y: 28, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.22 }, 2.04)
        .from('.lp-diff-line.is-del', { autoAlpha: 0, duration: 0.12, stagger: 0.16 }, 2.18)
        .fromTo(
          '.lp-diff-line.is-del .lp-diff-strike',
          { scaleX: 0 },
          { scaleX: 1, duration: 0.12, stagger: 0.16 },
          2.26,
        )
        .fromTo(
          '.lp-diff-line.is-add',
          { autoAlpha: 0 },
          { autoAlpha: 1, duration: 0.14, stagger: 0.16 },
          2.42,
        )
        .addLabel('fill', 3)
        .from('.lp-fill-row', { autoAlpha: 0.25, duration: 0.12, stagger: 0.1 }, 3.08)
        .addLabel('approve', 4)
        .from('.lp-gate-panel', { y: 14, autoAlpha: 0.45, duration: 0.24 }, 4.05)
        .to({}, { duration: 0.7 }, 4.3)

      const onHashClick = (event: MouseEvent) => {
        const link = (event.target as Element | null)?.closest?.('a[href^="#"]')
        if (!(link instanceof HTMLAnchorElement)) return
        const id = link.getAttribute('href')?.slice(1)
        if (!id) return
        const trigger = timeline.scrollTrigger
        if (!trigger) return
        const chapterIndex: Record<string, number> = {
          loop: 0,
          desk: 0,
          gate: 4,
        }
        const index = chapterIndex[id]
        if (index == null) return
        event.preventDefault()
        const progress = (index + 0.15) / 5
        const y = trigger.start + (trigger.end - trigger.start) * progress
        window.scrollTo({ top: y, behavior: 'auto' })
      }
      scope.addEventListener('click', onHashClick)

      ScrollTrigger.refresh()
      return () => {
        scope.removeEventListener('click', onHashClick)
        splits.forEach((split) => split.revert())
      }
    },
    { scope: root, dependencies: [reduced, desktop], revertOnUpdate: true },
  )
}
