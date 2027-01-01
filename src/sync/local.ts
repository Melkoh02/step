/*
 * Everything is kept in IndexedDB, one row for each list, goal, task and note. A row also knows
 * when it was last edited and whether the account has it yet. Deleted rows leave a marker, so
 * another device can hear about it.
 */
import { cleanItem, FIRST, newId } from '../data'
import { KINDS, type Change, type Data, type Item, type Kind, type Note } from '../types'

export const SCHEMA_VERSION = 1

/** A row as it travels to the account. */
export type SyncDoc = { id: string; kind: Kind; data: string; editedAt: number; deleted: boolean; schemaVersion: number }
type Row = { id: string; kind: Kind; item: Item | null; editedAt: number; /** Not in the account yet. */ dirty?: 1; /** Versions this device sent or received: anything else came from another device. */ seen?: number[] }
export type Edit = { kind: Kind; id: string; item: Item | null }
type Known = { cursor: number; offset: number; owner: string }

const NAME = 'step'
let opened: Promise<IDBDatabase> | null = null

function open() {
  return (opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.onupgradeneeded = () => {
      // Only rows that have `dirty` are in this index.
      request.result.createObjectStore('rows', { keyPath: 'id' }).createIndex('dirty', 'dirty')
      request.result.createObjectStore('known')
    }
    request.onsuccess = () => {
      // A newer version in another tab has to be able to change the database.
      request.result.onversionchange = () => { request.result.close(); opened = null }
      request.result.onclose = () => { opened = null }
      resolve(request.result)
    }
    request.onerror = () => { opened = null; reject(request.error) }
  }))
}

const got = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })

/** Runs work in one transaction: all of it is stored, or none. */
async function inOne<T>(mode: IDBTransactionMode, work: (rows: IDBObjectStore, known: IDBObjectStore) => Promise<T>): Promise<T> {
  const transaction = (await open()).transaction(['rows', 'known'], mode)
  const finished = new Promise<void>((resolve, reject) => { transaction.oncomplete = () => resolve(); transaction.onabort = () => reject(transaction.error) })
  finished.catch(() => {})
  const result = await work(transaction.objectStore('rows'), transaction.objectStore('known')).catch((error) => { try { transaction.abort() } catch { /* It already ended. */ } throw error })
  await finished
  return result
}

export const getKnown = <K extends keyof Known>(key: K) => inOne('readonly', (_, known) => got<Known[K] | undefined>(known.get(key)))
export const setKnown = <K extends keyof Known>(key: K, value: Known[K]) => inOne('readwrite', async (_, known) => { known.put(value, key) })

export async function loadAll(): Promise<Data> {
  const rows = await inOne('readonly', (store) => got<Row[]>(store.getAll()))
  const data: Data = { lists: [], goals: [], tasks: [], notes: [] }
  for (const row of rows) {
    const item = KINDS.includes(row.kind) && row.item && cleanItem(row.kind, row.item)
    if (item) (data[row.kind] as Item[]).push(item)
  }
  for (const kind of KINDS) (data[kind] as Item[]).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
  if (!rows.some((row) => row.id === FIRST.id)) data.lists.unshift(FIRST)
  return data
}

export function storeEdits(edits: Edit[], now = Date.now()) {
  return inOne('readwrite', async (rows, known) => {
    const time = now + ((await got<number | undefined>(known.get('offset'))) ?? 0)
    // The list everyone starts with counts as the oldest edit there is, so it never replaces one from another device.
    if (!(await got(rows.get(FIRST.id)))) rows.put({ id: FIRST.id, kind: 'lists', item: FIRST, editedAt: 1, dirty: 1 } satisfies Row)
    for (const { kind, id, item } of edits) {
      const was = await got<Row | undefined>(rows.get(id))
      rows.put({ id, kind, item, editedAt: Math.max(time, (was?.editedAt ?? 0) + 1), dirty: 1, seen: was?.seen } satisfies Row)
    }
  })
}

export const pendingCount = () => inOne('readonly', (rows) => got(rows.index('dirty').count()))

export async function pendingDocs(limit: number): Promise<SyncDoc[]> {
  const some = await inOne('readonly', (rows) => got<Row[]>(rows.index('dirty').getAll(null, limit)))
  return some.map(({ id, kind, item, editedAt }) => ({ id, kind, editedAt, deleted: !item, data: item ? JSON.stringify(item) : '', schemaVersion: SCHEMA_VERSION }))
}

/** These are on their way. The answer may get lost, so they count as this device's from here on. */
export const markSending = (docs: SyncDoc[]) =>
  inOne('readwrite', async (rows) => {
    for (const doc of docs) {
      const row = await got<Row | undefined>(rows.get(doc.id))
      if (row) rows.put({ ...row, seen: saw(row.seen, doc.editedAt) })
    }
  })

/** The account has these now, except those edited again in the meantime. */
export const markSent = (docs: SyncDoc[]) =>
  inOne('readwrite', async (rows) => {
    for (const doc of docs) {
      const row = await got<Row | undefined>(rows.get(doc.id))
      if (row?.editedAt !== doc.editedAt) continue
      delete row.dirty
      rows.put(row)
    }
  })

const saw = (seen: number[] = [], editedAt: number) => (seen.includes(editedAt) ? seen : [...seen.slice(-7), editedAt])
const words = (note: Note) => [note.title, ...note.blocks.map((block) => block.text ?? block.task)].join('\n').trim()
/** A note that would be lost because it was written on two devices, as a note of its own. */
function copyOf(lost: Item | null, kept: Item | null): Note | null {
  const note = lost as Note | null
  if (!note || !words(note) || (kept && words(kept as Note) === words(note))) return null
  return { ...note, id: newId(), order: note.order + 1e-4, title: `${note.title || 'Untitled'} (other version)` }
}

function parsed(doc: SyncDoc) {
  try {
    return cleanItem(doc.kind, { ...JSON.parse(doc.data), id: doc.id })
  } catch {
    return null
  }
}

/** Stores what other devices sent, where it is newer. Returns what changed. */
export const applyDocs = (docs: SyncDoc[], cursor?: number) =>
  inOne('readwrite', async (rows, known) => {
    const changes: Change[] = []
    const keep = (note: Note | null) => {
      if (!note) return
      rows.put({ id: note.id, kind: 'notes', item: note, editedAt: Date.now(), dirty: 1 } satisfies Row)
      changes.push({ kind: 'notes', id: note.id, set: note, whole: true })
    }
    for (const doc of docs) {
      if (!KINDS.includes(doc.kind)) continue
      const row = await got<Row | undefined>(rows.get(doc.id))
      // Edited here on top of that version, so this one is newer, whatever the clock said when.
      if (row?.dirty && row.editedAt < doc.editedAt && row.seen?.includes(doc.editedAt) && (row.item ? JSON.stringify(row.item) : '') !== doc.data) {
        rows.put({ ...row, editedAt: doc.editedAt + 1 })
        continue
      }
      // At the very same moment, what the account has wins, so every device ends up with the same.
      if (row && (row.editedAt > doc.editedAt || (row.editedAt === doc.editedAt && (row.item ? JSON.stringify(row.item) : '') === doc.data))) {
        if (!row.dirty) continue
        // Sent before, but the answer never came.
        if (row.editedAt === doc.editedAt) delete row.dirty
        else if (doc.kind === 'notes' && !doc.deleted && !row.seen?.includes(doc.editedAt)) keep(copyOf(parsed(doc), row.item))
        // Remembered, so correctFuture doesn't bring this edit back to before that version.
        rows.put({ ...row, seen: saw(row.seen, doc.editedAt) })
        continue
      }
      const item = doc.deleted ? null : parsed(doc)
      if (!item && !doc.deleted) continue
      if (row?.dirty && row.kind === 'notes') keep(copyOf(row.item, item))
      rows.put({ id: doc.id, kind: doc.kind, item, editedAt: doc.editedAt, seen: saw(row?.seen, doc.editedAt) } satisfies Row)
      changes.push(item ? { kind: doc.kind, id: doc.id, set: item, whole: true } : { kind: doc.kind, id: doc.id })
    }
    if (cursor !== undefined) known.put(Math.max(cursor, (await got<number | undefined>(known.get('cursor'))) ?? 0), 'cursor')
    return changes
  })

/**
 * Edits made while this device's clock was ahead would win from everything. Bring them back to now,
 * but not to before a version they were made on top of: the account would refuse them. It never has
 * versions from more than a day ahead.
 */
export const correctFuture = (serverNow: number) =>
  inOne('readwrite', async (rows) => {
    for (const row of await got<Row[]>(rows.index('dirty').getAll())) {
      if (row.editedAt <= serverNow) continue
      const before = (row.seen ?? []).filter((at) => at < row.editedAt && at < serverNow + 864e5)
      rows.put({ ...row, editedAt: Math.max(serverNow, ...before.map((at) => at + 1)) })
    }
  })

/** Forgets the account but keeps the tasks, as if they were made here. */
export const startOver = () =>
  inOne('readwrite', async (rows, known) => {
    for (const row of await got<Row[]>(rows.getAll())) if (row.item) rows.put({ ...row, dirty: 1 }); else rows.delete(row.id)
    known.clear()
  })

export const clearAll = () => inOne('readwrite', async (rows, known) => { rows.clear(); known.clear() })
