import { useLayoutEffect } from 'react'
import { calm } from '../narrow'
import { useStep } from '../store'

/*
 * Whatever was on screen before a change glides to where it is after it, also from one view to
 * another. The store calls `measure` just before React draws the change.
 */
type Before = { rects: Map<string, DOMRect>; fills: Map<string, string> }
let before: Before | null = null
const running = new Set<Animation>()
const MANY = 60

const marked = () => document.querySelectorAll<HTMLElement>('[data-t], [data-fill]')
const fillOf = (el: HTMLElement) => el.querySelector<HTMLElement>('.tile')?.style.getPropertyValue('--f') ?? ''
const main = () => document.getElementById('main')

function measure() {
  if (before || calm()) return
  before = { rects: new Map(), fills: new Map() }
  for (const el of main()?.querySelectorAll<HTMLElement>('[data-t]') ?? []) before.rects.set(el.dataset.t!, el.getBoundingClientRect())
  for (const el of marked()) before.fills.set(el.dataset.t ?? el.dataset.fill!, fillOf(el))
}

useStep.subscribe((s, was) => {
  if (s.shown !== was.shown || s.place !== was.place || s.looks !== was.looks || s.shut !== was.shut || s.side !== was.side || s.task !== was.task || s.month !== was.month || s.day !== was.day || s.note !== was.note) measure()
})

function play(el: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
  const animation = el.animate(frames, options)
  running.add(animation)
  animation.onfinish = animation.oncancel = () => running.delete(animation)
}

export function useGlide() {
  useLayoutEffect(() => {
    if (!before) return
    const { rects, fills } = before
    before = null
    for (const animation of running) animation.cancel()
    const box = main()?.getBoundingClientRect()
    if (!box) return
    const { dragging } = useStep.getState()
    let fresh = 0, count = 0
    const moves: (() => void)[] = []
    for (const el of main()!.querySelectorAll<HTMLElement>('[data-t]')) {
      const now = el.getBoundingClientRect(), was = rects.get(el.dataset.t!)
      if (now.top > box.bottom || now.bottom < box.top || ++count > MANY || el.dataset.t === dragging) continue
      if (was) {
        const x = was.left - now.left, y = was.top - now.top
        if (Math.abs(x) + Math.abs(y) > 1) moves.push(() => play(el, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 440, easing: 'cubic-bezier(.25, 1.18, .4, 1)' }))
      } else {
        const delay = Math.min(fresh++, 8) * 22
        moves.push(() => play(el, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' }))
      }
    }
    for (const el of marked()) {
      const was = fills.get(el.dataset.t ?? el.dataset.fill!), now = fillOf(el), tile = el.querySelector('.tile')
      if (!tile || !was || !now || was === now) continue
      moves.push(() => {
        play(tile.querySelector('i')!, [{ transform: `scaleY(${was})` }, { transform: `scaleY(${now})` }], { duration: 480, easing: 'cubic-bezier(.3, 1.45, .5, 1)' })
        if (now !== '1') return
        play(tile, [{ scale: 1 }, { scale: 1.22 }, { scale: 1 }], { duration: 420, easing: 'ease-out' })
        const check = tile.querySelector('svg')
        if (check) play(check, [{ opacity: 0, scale: 0.3 }, { opacity: 1, scale: 1 }], { duration: 340, delay: 90, easing: 'cubic-bezier(.3, 1.45, .5, 1)', fill: 'backwards' })
      })
    }
    for (const move of moves) move()
  })
}
