import type { PointerEvent as ReactPointerEvent } from 'react'
import { dragEnd, dragStart, dragTo, openMenu, toggleTask } from '../actions'
import { HEX, isDone } from '../data'
import { calm, narrow } from '../narrow'
import { listOf, taskOf, useStep } from '../store'

/* Dragging, swiping and holding. A press that became one of these is not also a click. */
const HOLD = 420
const EDGE = 48
let spent = false
export const wasGesture = () => { const was = spent; spent = false; return was }
const spend = () => { spent = true; setTimeout(() => { spent = false }, 300) }

// A browser only lets a touch be kept from scrolling if something listened for that before it began.
addEventListener('touchmove', () => {}, { passive: false })

type Point = { x: number; y: number }

/** Follows one press until it ends. Touch keeps its events only while the page may not scroll. */
function follow(start: PointerEvent, on: { move: (at: Point, stop: () => void) => void; end: (kept: boolean) => void; holds: () => boolean }) {
  const move = (event: PointerEvent) => { if (event.pointerId === start.pointerId) on.move({ x: event.clientX, y: event.clientY }, stop) }
  const up = (event: PointerEvent) => { if (event.pointerId === start.pointerId) { stop(); on.end(event.type === 'pointerup') } }
  const still = (event: TouchEvent) => { if (on.holds() && event.cancelable) event.preventDefault() }
  const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && on.holds()) { event.stopPropagation(); stop(); on.end(false) } }
  function stop() {
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', up)
    removeEventListener('pointercancel', up)
    start.target?.removeEventListener('touchmove', still as EventListener)
    removeEventListener('keydown', escape, true)
  }
  addEventListener('pointermove', move)
  addEventListener('pointerup', up)
  addEventListener('pointercancel', up)
  // On what was touched, since that keeps getting them even after it has left the page.
  start.target?.addEventListener('touchmove', still as EventListener, { passive: false })
  addEventListener('keydown', escape, true)
  return stop
}

export function onPress({ nativeEvent: event }: ReactPointerEvent) {
  spent = false
  if (event.button || !event.isPrimary) return
  const target = event.target as Element
  const tile = target.closest('.tile[data-tick]')
  if (tile) return holdTile(event, tile)
  const item = target.closest<HTMLElement>('#main [data-t]')
  if (!item || target.closest('[data-still], input, textarea') || item.tagName === 'TR') return
  if (event.pointerType === 'mouse') drag(event, item, false)
  else touch(event, item)
}

/** Holding a tile, or a right click on it, offers every status. */
export const offerStatus = (target: Element) => { const tile = target.closest<HTMLElement>('.tile[data-tick]'); if (tile) openMenu('status', tile.dataset.tick!, tile); return !!tile }
function holdTile(event: PointerEvent, tile: Element) {
  let held = false
  const timer = setTimeout(() => { held = true; offerStatus(tile); navigator.vibrate?.(8) }, HOLD)
  follow(event, {
    holds: () => held,
    move: (at, stop) => { if (!held && Math.hypot(at.x - event.clientX, at.y - event.clientY) > 10) { clearTimeout(timer); stop() } },
    end: () => { clearTimeout(timer); if (held) spend() },
  })
}

/** A finger: sideways swipes a row, holding picks it up, and anything else scrolls. */
function touch(event: PointerEvent, item: HTMLElement) {
  let mode: 'wait' | 'swipe' = 'wait'
  const row = item.matches('.swipe') ? swipe(item) : null
  const timer = setTimeout(() => { stopAll(); navigator.vibrate?.(8); drag(event, item, true) }, HOLD)
  const stopAll = follow(event, {
    holds: () => mode === 'swipe',
    move: (at, stop) => {
      const x = at.x - event.clientX, y = at.y - event.clientY
      if (mode === 'swipe') return row!.move(x)
      if (Math.hypot(x, y) < 10) return
      clearTimeout(timer)
      if (row && Math.abs(x) > Math.abs(y)) { mode = 'swipe'; row.move(x) } else stop()
    },
    end: (kept) => { clearTimeout(timer); if (mode === 'swipe') { spend(); row!.end(kept) } },
  })
}

const FAR = 80
function swipe(item: HTMLElement) {
  const front = item.querySelector<HTMLElement>('.row')!, under = item.querySelector<HTMLElement>('.under')!, id = item.dataset.t!
  let x = 0
  return {
    move(by: number) {
      const s = useStep.getState(), task = taskOf(s, id)
      if (!task) return
      x = Math.sign(by) * Math.min(Math.abs(by), 130)
      const far = Math.abs(x) > FAR
      front.style.transform = `translateX(${x}px)`
      under.hidden = false
      under.textContent = x > 0 ? (isDone(task) ? 'Open again' : 'Done') : 'Move date'
      under.style.cssText = `justify-content: ${x > 0 ? 'flex-start' : 'flex-end'}; ${far ? `background: ${x > 0 ? HEX[listOf(s, task.list).colour] : 'var(--ink)'}; color: #141414` : ''}`
    },
    end(kept: boolean) {
      front.style.transform = ''
      const hide = () => { under.hidden = true }
      if (calm()) hide()
      else front.animate([{ transform: `translateX(${x}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3, 1.45, .5, 1)' }).onfinish = hide
      if (kept && x > FAR) toggleTask(id)
      if (kept && x < -FAR) openMenu('due', id, item)
    },
  }
}

/** Picks a task up. It moves in the list as it goes, and the others make room. */
function drag(event: PointerEvent, item: HTMLElement, now: boolean) {
  const id = item.dataset.t!, from = { x: event.clientX, y: event.clientY }
  let ghost: HTMLElement | null = null, at = from, frame = 0, last = ''
  const lift = () => {
    const box = item.getBoundingClientRect()
    ghost = item.cloneNode(true) as HTMLElement
    ghost.removeAttribute('data-t')
    ghost.classList.add('ghost')
    ghost.style.cssText = `width: ${box.width}px; height: ${box.height}px; left: ${box.left}px; top: ${box.top}px`
    document.body.append(ghost)
    document.documentElement.classList.add('dragging')
    dragStart(id)
    frame = requestAnimationFrame(scroll)
  }
  /** Near an edge the page moves along. */
  const scroll = () => {
    const main = document.getElementById('main'), board = main?.querySelector('.board')
    const push = (value: number, low: number, high: number) => Math.max(-7, Math.min(7, (value < low + EDGE ? value - low - EDGE : value > high - EDGE ? value - high + EDGE : 0) / 5))
    if (main) {
      const box = main.getBoundingClientRect(), before = [main.scrollTop, main.scrollLeft, board?.scrollLeft].join()
      const x = push(at.x, box.left, box.right)
      main.scrollBy(x, push(at.y, box.top, box.bottom))
      board?.scrollBy(x, 0)
      if (before !== [main.scrollTop, main.scrollLeft, board?.scrollLeft].join()) place()
    }
    frame = requestAnimationFrame(scroll)
  }
  const place = () => {
    const under = document.elementFromPoint(at.x, at.y)?.closest('#main [data-drop], #main .col, #main .group')
    const zone = under?.matches('[data-drop]') ? (under as HTMLElement) : under?.querySelector<HTMLElement>('[data-drop]')
    if (!zone) return
    const all = [...zone.querySelectorAll<HTMLElement>(':scope > [data-t]')], own = all.findIndex((el) => el.dataset.t === id)
    // Where the others would be without this one, so making room for it doesn't change the answer.
    const gap = own >= 0 ? (all[own + 1] ? all[own + 1].offsetTop - all[own].offsetTop : all[own].offsetHeight) : 0
    const y = at.y - zone.getBoundingClientRect().top
    const next = all.find((el, i) => i !== own && y < el.offsetTop - (own >= 0 && i > own ? gap : 0) + el.offsetHeight / 2)
    const spot = `${zone.dataset.drop} ${next?.dataset.t}`
    if (spot === last) return
    last = spot
    // At the end of a group means after its last one, not at the end of everything.
    const others = all.filter((_, i) => i !== own), tasks = useStep.getState().shown.tasks.filter((task) => task.id !== id)
    const after = others.length ? tasks[tasks.findIndex((task) => task.id === others.at(-1)!.dataset.t) + 1]?.id : undefined
    dragTo(id, zone.dataset.drop!, next?.dataset.t ?? after)
  }
  const end = (kept: boolean) => {
    cancelAnimationFrame(frame)
    if (!ghost) return
    spend()
    document.documentElement.classList.remove('dragging')
    const was = ghost.getBoundingClientRect()
    ghost.remove()
    dragEnd(kept)
    requestAnimationFrame(() => {
      const el = document.querySelector(`#main [data-t="${CSS.escape(id)}"]`)
      if (!el || calm()) return
      const box = el.getBoundingClientRect()
      el.animate([{ transform: `translate(${was.left - box.left}px, ${was.top - box.top}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.25, 1.18, .4, 1)' })
    })
  }
  if (now) { lift(); spend() }
  follow(event, {
    holds: () => !!ghost,
    move: (next) => {
      at = next
      if (!ghost) { if (Math.hypot(at.x - from.x, at.y - from.y) < 6) return; if (!item.closest('[data-drop]')) return; lift() }
      ghost!.style.translate = `${at.x - from.x}px ${at.y - from.y}px`
      place()
    },
    end,
  })
}

/** Pulling the top of a sheet down closes it, as sheets on a phone do. */
export function pullToClose(event: ReactPointerEvent<HTMLElement>, close: () => void) {
  if (!narrow() || (event.target as Element).closest('button')) return
  const sheet = event.currentTarget.closest<HTMLElement>('.sheet')!, from = event.clientY
  let y = 0
  follow(event.nativeEvent, {
    holds: () => true,
    move: (at) => { y = Math.max(0, at.y - from); sheet.style.translate = `0 ${y}px` },
    end: (kept) => {
      if (kept && y > 90) return close()
      sheet.style.translate = ''
      if (!calm()) sheet.animate([{ translate: `0 ${y}px` }, { translate: '0 0' }], { duration: 300, easing: 'cubic-bezier(.25, 1.18, .4, 1)' })
    },
  })
}
