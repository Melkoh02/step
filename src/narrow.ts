import { useSyncExternalStore } from 'react'

const media = (query: string) => {
  const list = typeof matchMedia === 'undefined' ? null : matchMedia(query)
  const subscribe = (onChange: () => void) => { list?.addEventListener('change', onChange); return () => list?.removeEventListener('change', onChange) }
  const now = () => list?.matches ?? false
  return { now, use: () => useSyncExternalStore(subscribe, now) }
}
const phone = media('(max-width: 640px)'), tight = media('(max-width: 1000px)'), still = media('(prefers-reduced-motion: reduce)')
/** As narrow as a phone. */
export const narrow = phone.now
export const useNarrow = phone.use
/** Too narrow for a list with a task open beside it. */
export const useTight = tight.use
/** The device asks for less movement. */
export const calm = still.now
