import { narrow } from '../narrow'
import { useStep, type Remembered, type Screen } from '../store'

/*
 * On a phone, the back button or gesture closes what is open instead of leaving. While anything
 * is open there is one extra step in the history to go back from.
 */
type S = Remembered & Screen
const open = (s: S): Partial<S> | null =>
  s.menu ? { menu: null } : s.finding ? { finding: false } : s.account ? { account: false } : s.incoming ? { incoming: null } : !narrow() ? null : s.task ? { task: '' } : s.side ? { side: false } : s.place === 'notes' && s.reading ? { reading: false } : null

export function startBack() {
  let extra = history.state?.step === 'open'
  let leaving = false
  const settle = () => {
    if (leaving) return
    const some = !!open(useStep.getState())
    if (some && !extra) { history.pushState({ step: 'open' }, ''); extra = true }
    else if (!some && extra) { leaving = true; history.back() }
  }
  addEventListener('popstate', () => {
    extra = false
    if (leaving) leaving = false
    else { const close = open(useStep.getState()); if (close) useStep.setState(close) }
    settle()
  })
  // After everything one action does, so moving from one sheet to the next changes nothing.
  let waiting = false
  const later = () => { if (waiting) return; waiting = true; queueMicrotask(() => { waiting = false; settle() }) }
  useStep.subscribe(later)
  settle()
}
