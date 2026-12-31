import { cleanItem, diff, fitted, patch } from './data'
import { today } from './days'
import { change, notify, useStep } from './store'
import { KINDS, type Change, type Data, type Item } from './types'

const FORMAT = 1

export const toBackup = (data: Data) => JSON.stringify({ app: 'step', format: FORMAT, saved: today(), ...data })

/** Reads a backup, or says in plain words why it can't. */
export function fromBackup(text: string): { data: Data; saved: string } {
  let raw: Record<string, unknown>
  try { raw = JSON.parse(text) } catch { throw new Error('That file isn’t a Step backup.') }
  if (raw?.app !== 'step' || !Array.isArray(raw.lists)) throw new Error('That file isn’t a Step backup.')
  if (typeof raw.format === 'number' && raw.format > FORMAT) throw new Error('That backup comes from a newer Step. Reload this page and try again.')
  const data: Data = { lists: [], goals: [], tasks: [], notes: [] }
  const seen = new Set<string>()
  for (const kind of KINDS) {
    for (const row of Array.isArray(raw[kind]) ? raw[kind] : []) {
      const item = cleanItem(kind, row)
      if (!item || seen.has(item.id)) continue
      seen.add(item.id)
      ;(data[kind] as Item[]).push(item)
    }
  }
  return { data: fitted(data), saved: typeof raw.saved === 'string' ? raw.saved : '' }
}

export function saveBackup() {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([toBackup(useStep.getState().data)], { type: 'application/json' }))
  link.download = `step-${today()}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  useStep.setState({ backedUp: today() })
  notify('Backup saved to your downloads')
}

export function pickBackup() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    try {
      useStep.setState({ incoming: fromBackup(await file.text()) })
    } catch (error) {
      notify((error as Error).message)
    }
  }
  input.click()
}

/** Adds what is missing here. What is here already stays as it is. */
export function added(data: Data, incoming: Data): Data {
  const here = new Set(KINDS.flatMap((kind) => (data[kind] as Item[]).map((item) => item.id)))
  const changes = diff({ lists: [], goals: [], tasks: [], notes: [] }, incoming).filter((one: Change) => !here.has(one.id))
  return patch(data, changes)
}
export function restore(how: 'replace' | 'add') {
  const { incoming } = useStep.getState()
  if (!incoming) return
  change((data) => (how === 'add' ? added(data, incoming.data) : patch(data, diff(data, incoming.data))), how === 'add' ? 'Added what was missing' : 'Backup restored', { incoming: null })
}
