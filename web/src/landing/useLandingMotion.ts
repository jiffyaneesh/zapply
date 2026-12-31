import { useEffect, type RefObject } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { animate, onScroll, splitText, stagger, type JSAnimation } from 'animejs'
import type { TextSplitter } from 'animejs'

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText)

export function useLandingMotion(root: RefObject<HTMLElement | null>, reduced: boolean) {
  useGSAP(
    () => {
      const scope = root.current
      if (!scope || reduced) return

      const splits: SplitText[] = []
      const revealHeading = (heading: HTMLElement, scroll: boolean) => {
        const split = SplitText.create(heading, {
          type: 'lines, words',
          mask: 'lines',
          linesClass: 'lp-split-line',
          autoSplit: true,
          onSplit(self) {
            return gsap.from(self.words, {
              yPercent: 110,
              duration: 0.9,
              stagger: 0.035,
              ease: 'power3.out',
              scrollTrigger: scroll
                ? {
                    trigger: heading,
                    start: 'top 82%',
                    toggleActions: 'play none none none',
                  }
                : undefined,
            })
          },
        })
        splits.push(split)
      }

      scope.querySelectorAll<HTMLElement>('[data-split]').forEach((heading) => {
        revealHeading(heading, false)
      })
      scope.querySelectorAll<HTMLElement>('[data-split-scroll]').forEach((heading) => {
        revealHeading(heading, true)
      })

      gsap.utils.toArray<HTMLElement>('[data-parallax]').forEach((node) => {
        const distance = Number(node.dataset.parallax ?? '12')
        gsap.fromTo(
          node,
          { yPercent: -distance },
          {
            yPercent: distance,
            ease: 'none',
            scrollTrigger: {
              trigger: node.parentElement ?? node,
              start: 'top bottom',
              end: 'bottom top',
              scrub: true,
            },
          },
        )
      })

      gsap.utils.toArray<HTMLElement>('[data-drift]').forEach((node) => {
        const distance = Number(node.dataset.drift ?? '10')
        gsap.fromTo(
          node,
          { xPercent: -distance },
          {
            xPercent: distance,
            ease: 'none',
            scrollTrigger: {
              trigger: node.parentElement ?? node,
              start: 'top bottom',
              end: 'bottom top',
              scrub: true,
            },
          },
        )
      })

      gsap.to('.lp-rail-ink', {
        scaleY: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: scope,
          start: 'top top',
          end: 'bottom bottom',
          scrub: true,
        },
      })

      gsap.fromTo(
        '.lp-loop-thread-ink',
        { scaleX: 0 },
        {
          scaleX: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: '#loop',
            start: 'top 72%',
            end: 'bottom 36%',
            scrub: true,
          },
        },
      )

      const media = gsap.matchMedia()
      media.add('(min-width: 901px)', () => {
        const stage = scope.querySelector('.lp-loop-stage')
        if (!stage) return
        const steps = gsap.utils.toArray<HTMLElement>('.lp-loop li')
        gsap.timeline({
          scrollTrigger: {
            trigger: '.lp-loop-pin',
            start: 'top top',
            end: '+=1600',
            pin: stage,
            scrub: 0.65,
            onUpdate(self) {
              const active = Math.min(steps.length - 1, Math.floor(self.progress * steps.length))
              steps.forEach((step, index) => {
                step.classList.toggle('is-on', index === active)
              })
            },
          },
        }).from('.lp-loop li', {
          y: 48,
          autoAlpha: 0,
          stagger: 0.18,
          ease: 'power2.out',
        })
        return () => {
          steps.forEach((step) => step.classList.remove('is-on'))
        }
      })

      ScrollTrigger.refresh()
      return () => {
        splits.forEach((split) => split.revert())
        media.revert()
      }
    },
    { scope: root, dependencies: [reduced], revertOnUpdate: true },
  )

  useEffect(() => {
    const scope = root.current
    if (!scope || reduced) return

    const animations: JSAnimation[] = []
    const splitters: TextSplitter[] = []
    const cleanups: Array<() => void> = []

    scope.querySelectorAll<HTMLElement>('[data-anime-split]').forEach((heading) => {
      const split = splitText(heading, { words: { wrap: 'clip' }, accessible: true })
      splitters.push(split)
      animations.push(
        animate(split.words, {
          y: ['110%', '0%'],
          delay: stagger(45),
          duration: 700,
          ease: 'out(3)',
          autoplay: onScroll({
            target: heading,
            enter: 'bottom top',
            sync: 'play pause',
          }),
        }),
      )
    })

    animations.push(
      animate('.lp-sources li', {
        y: [28, 0],
        opacity: [0.15, 1],
        delay: stagger(90),
        duration: 640,
        ease: 'out(3)',
        autoplay: onScroll({ target: '#gate', enter: 'bottom top', sync: 'play pause' }),
      }),
    )

    animations.push(
      animate('.lp-keys p', {
        y: [22, 0],
        opacity: [0.2, 1],
        delay: stagger(80),
        duration: 640,
        ease: 'out(3)',
        autoplay: onScroll({ target: '#keys', enter: 'bottom top', sync: 'play pause' }),
      }),
    )

    scope.querySelectorAll<HTMLElement>('.lp-float-photo, .lp-stamp-photo, .lp-keys-photo').forEach((photo) => {
      animations.push(
        animate(photo, {
          clipPath: ['inset(10% 8% 10% 8%)', 'inset(0% 0% 0% 0%)'],
          duration: 900,
          ease: 'out(3)',
          autoplay: onScroll({
            target: photo,
            enter: 'bottom top',
            sync: 'play pause',
          }),
        }),
      )
    })

    const buttons = scope.querySelectorAll<HTMLElement>('.lp-btn, .lp-mark, .lp-icon')
    buttons.forEach((button) => {
      const enter = () => {
        animations.push(animate(button, { scale: 1.045, duration: 280, ease: 'out(3)' }))
      }
      const leave = () => {
        animations.push(animate(button, { scale: 1, duration: 280, ease: 'out(3)' }))
      }
      button.addEventListener('pointerenter', enter)
      button.addEventListener('pointerleave', leave)
      cleanups.push(() => {
        button.removeEventListener('pointerenter', enter)
        button.removeEventListener('pointerleave', leave)
      })
    })

    return () => {
      cleanups.forEach((cleanup) => cleanup())
      animations.forEach((animation) => animation.revert())
      splitters.forEach((split) => split.revert())
    }
  }, [reduced, root])
}
