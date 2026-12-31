/*
 * Keeps what is on screen, what is stored on this device and what other open tabs show the same.
 */
import { diff, FIRST, patch } from './data'
import { forget, setData, useStep } from './store'
import { clearAll, loadAll, storeEdits, type Edit } from './sync/local'
import type { Change, Data, Item } from './types'

type Message = { changes: Change[] } | { reload: true } | { edited: true }
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('step')
const PAUSE = 120

/** What is stored, or on its way there. */
let saved: Data = useStep.getState().data
let timer: ReturnType<typeof setTimeout> | undefined
let line: Promise<unknown> = Promise.resolve()
let onEdit = () => {}
/** Called after edits are stored, in whichever tab they were made. */
export const whenEdited = (callback: () => void) => { onEdit = callback }

export async function startKeeping() {
  tabs?.addEventListener('message', ({ data: message }: MessageEvent<Message>) => {
    if ('reload' in message) location.reload()
    else if ('edited' in message) onEdit()
    else show(message.changes)
  })
  try {
    saved = await loadAll()
    setData(saved, { ready: true })
  } catch (error) {
    console.error(error)
    useStep.setState({ ready: true, trouble: 'This browser doesn’t let Step keep anything. Private windows often don’t.' })
    return
  }
  useStep.subscribe((s) => {
    if (s.data === saved || timer) return
    timer = setTimeout(flush, PAUSE)
  })
  // The page may be closed any moment after this.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush() })
  addEventListener('pagehide', () => void flush())
}

/** Stores what changed. Resolves once it and everything before it is stored. */
export function flush(): Promise<unknown> {
  clearTimeout(timer)
  timer = undefined
  const { data } = useStep.getState()
  const changes = diff(saved, data)
  saved = data
  if (!changes.length) return line
  const edits: Edit[] = changes.map(({ kind, id }) => ({ kind, id, item: (data[kind] as Item[]).find((item) => item.id === id) ?? null }))
  line = line.then(() => storeEdits(edits)).then(() => {
    tabs?.postMessage({ changes: edits.map(({ kind, id, item }) => (item ? { kind, id, set: item, whole: true } : { kind, id })) } satisfies Message)
    tabs?.postMessage({ edited: true } satisfies Message)
    if (useStep.getState().trouble) useStep.setState({ trouble: '' })
    askToStay()
    onEdit()
  }).catch((error) => {
    console.error(error)
    useStep.setState({ trouble: 'Your last changes couldn’t be kept. The device may be full. Save a backup.' })
  })
  return line
}

/** Shows what another tab or device changed. It is stored already. */
export function show(changes: Change[]) {
  const { data } = useStep.getState()
  // What was edited here in the last moment is newer, and is about to be stored over it.
  const newer = new Set(diff(saved, data).map(({ id }) => id))
  saved = patch(saved, changes)
  const next = patch(data, changes.filter(({ id }) => !newer.has(id)))
  if (!newer.size) saved = next
  setData(next)
}
/** The same, for changes from the account: other tabs haven't heard of them yet. */
export function receive(changes: Change[]) {
  show(changes)
  tabs?.postMessage({ changes } satisfies Message)
  // Two devices can each delete what was the other's last list.
  if (!useStep.getState().data.lists.length) setData({ ...useStep.getState().data, lists: [{ ...FIRST }] })
}

/** Empties this device, in every tab. */
export async function wipe() {
  await flush()
  await clearAll()
  forget()
  saved = { lists: [FIRST], goals: [], tasks: [], notes: [] }
  setData(saved, { place: FIRST.id, note: '', reading: false, looks: {}, shut: {}, into: '', backedUp: '' })
  tabs?.postMessage({ reload: true } satisfies Message)
}

let asked = false
/** Asks the browser not to clear the tasks when it runs short of room. */
function askToStay() {
  if (asked) return
  asked = true
  void navigator.storage?.persist?.().catch(() => {})
}
