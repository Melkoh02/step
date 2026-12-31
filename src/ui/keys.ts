import { focusAdd, look } from '../actions'
import { hasViews, undo, useStep } from '../store'
import type { View } from '../types'

export const VIEWS: [View, string][] = [['list', 'List'], ['board', 'Board'], ['table', 'Table'], ['calendar', 'Calendar']]

export function onKey(event: KeyboardEvent) {
  const s = useStep.getState(), key = event.key.toLowerCase(), control = event.ctrlKey || event.metaKey
  const field = event.target instanceof HTMLElement && event.target.matches('input, textarea')
  const covered = !!(s.menu || s.finding || s.account || s.incoming)
  if (event.isComposing) return
  if (key === 'escape') {
    if (s.menu) return useStep.setState({ menu: null })
    if (covered) return
    if (field) return (event.target as HTMLElement).blur()
    if (s.task) useStep.setState({ task: '' })
    return
  }
  if (covered) return
  if (control && key === 'k') { event.preventDefault(); return useStep.setState({ finding: true }) }
  if (field || event.altKey) return
  if (control && key === 'z' && !event.shiftKey) { event.preventDefault(); return undo() }
  if (control) return
  if (key === '/') { event.preventDefault(); useStep.setState({ finding: true }) }
  if (key === 'n' && s.place !== 'notes') { event.preventDefault(); focusAdd() }
  const view = VIEWS[+key - 1]
  if (view && hasViews(s)) look({ view: view[0] })
}
