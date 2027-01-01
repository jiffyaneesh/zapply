import { type RefObject } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import { ROLE_SCORE, chapterFromProgress, type ChapterId } from './holdMock'

gsap.registerPlugin(useGSAP, ScrollTrigger, MotionPathPlugin)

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

      const curtain = scope.querySelector<HTMLElement>('.lp-curtain')

      if (reduced) {
        document.documentElement.style.background = ''
        if (curtain) curtain.style.display = 'none'
        onProgress(1)
        onExplode?.(1)
        onChapter('approve')
        return
      }

      // Smooth, lag-free reveal from complete black after first paint
      const introTl = gsap.timeline({ delay: 0.18 })
      if (curtain) {
        introTl
          .to(curtain, {
            yPercent: -100,
            duration: 0.85,
            ease: 'power4.inOut',
            onStart: () => {
              document.documentElement.style.background = ''
            },
            onComplete: () => {
              curtain.style.display = 'none'
            },
          })
          .fromTo(
            '.lp-hero-anim',
            { y: 26, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.72,
              stagger: 0.08,
              ease: 'power3.out',
              clearProps: 'transform',
            },
            '-=0.45',
          )
      }

      if (!desktop) {
        onProgress(0.2)
        onExplode?.(0.35)
        onChapter('discover')
        return
      }

      // Fade 3D stage cleanly during text/video middle sections so nothing looks cluttered
      const stage = scope.querySelector<HTMLElement>('.lp-stage')
      if (stage) {
        ScrollTrigger.create({
          trigger: '.lp-thesis',
          start: 'top 75%',
          end: 'bottom 25%',
          onEnter: () => gsap.to(stage, { opacity: 0.12, duration: 0.45, overwrite: 'auto' }),
          onLeave: () => gsap.to(stage, { opacity: 0.22, duration: 0.45, overwrite: 'auto' }),
          onEnterBack: () => gsap.to(stage, { opacity: 0.12, duration: 0.45, overwrite: 'auto' }),
          onLeaveBack: () => gsap.to(stage, { opacity: 1, duration: 0.45, overwrite: 'auto' }),
        })
        ScrollTrigger.create({
          trigger: '.lp-story',
          start: 'top 70%',
          end: 'bottom 30%',
          onEnter: () => gsap.to(stage, { opacity: 1, duration: 0.45, overwrite: 'auto' }),
          onLeave: () => gsap.to(stage, { opacity: 0.15, duration: 0.45, overwrite: 'auto' }),
          onEnterBack: () => gsap.to(stage, { opacity: 1, duration: 0.45, overwrite: 'auto' }),
          onLeaveBack: () => gsap.to(stage, { opacity: 0.22, duration: 0.45, overwrite: 'auto' }),
        })
      }

      // Expanding Abstract Video Portal (#thesis)
      const portal = scope.querySelector<HTMLElement>('.lp-portal-frame')
      if (portal) {
        gsap.fromTo(
          portal,
          { scale: 0.88, borderRadius: '18px' },
          {
            scale: 1,
            borderRadius: '6px',
            ease: 'none',
            scrollTrigger: {
              trigger: '.lp-thesis',
              start: 'top 85%',
              end: 'center center',
              scrub: 0.5,
            },
          },
        )
      }

      // Subtle clean parallax on constellation columns
      scope.querySelectorAll<HTMLElement>('[data-parallax-y]').forEach((card) => {
        const shift = Number(card.dataset.parallaxY ?? '18')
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

      // Pinned 5-Stage Exploded Engine (#loop)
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
          end: '+=4400',
          pin: pin,
          scrub: 0.35,
          anticipatePin: 1,
          onUpdate(self) {
            onProgress(self.progress)
            onExplode?.(Math.min(1, self.progress * 1.3))
            onChapter(chapterFromProgress(self.progress))
          },
          onRefresh(self) {
            onProgress(self.progress)
            onExplode?.(Math.min(1, self.progress * 1.3))
            onChapter(chapterFromProgress(self.progress))
          },
        },
      })

      timeline
        .addLabel('discover', 0)
        .fromTo(
          '.lp-fly-card',
          { x: 0, y: 0, rotate: -6, autoAlpha: 1 },
          {
            duration: 0.82,
            motionPath: {
              path: [
                { x: 0, y: 0 },
                { x: 72, y: -16 },
                { x: 164, y: 6 },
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
        .fromTo('.lp-diff-sheet', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.22 }, 2.04)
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
        .from('.lp-gate-panel', { y: 12, autoAlpha: 0.45, duration: 0.24 }, 4.05)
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
      }
    },
    { scope: root, dependencies: [reduced, desktop], revertOnUpdate: true },
  )
}
