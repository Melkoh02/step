import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FIRST, makeTask, patch } from '../data'
import type { Data, Note, Task } from '../types'
import { RefusedError, type Cloud, type SyncStatus } from './engine'
import { FakeCloud } from './fake-cloud'

type Local = typeof import('./local')
type Edit = import('./local').Edit

/** A device: its own database, its own copy of the code, and what it has on screen. */
async function device(cloud: FakeCloud) {
  vi.resetModules()
  const store = new IDBFactory()
  vi.stubGlobal('indexedDB', store)
  const local: Local = await import('./local'), engineCode = await import('./engine')
  await local.pendingCount()
  let screen: Data = await local.loadAll()
  const statuses: SyncStatus[] = []
  // Each device has its own copy of the code, so it only knows its own kind of refusal.
  const reached: Cloud = {
    fetchSince: (cursor) => cloud.fetchSince(cursor),
    commit: (docs) => cloud.commit(docs).catch((error) => { throw error instanceof RefusedError ? new engineCode.RefusedError(error.message) : error }),
    listen: (...given) => cloud.listen(...given),
    clockOffset: () => cloud.clockOffset(),
  }
  const make = () => new engineCode.SyncEngine(reached, (changes) => { screen = patch(screen, changes) }, (status) => statuses.push(status))
  let engine = make()
  return {
    local, statuses,
    get screen() { return screen },
    async save(...given: Edit[] | [number, ...Edit[]]) {
      const [at, ...rest] = given, edits = (typeof at === 'number' ? rest : given) as Edit[]
      screen = patch(screen, edits.map(({ kind, id, item }) => (item ? { kind, id, set: item, whole: true } : { kind, id })))
      await local.storeEdits(edits, typeof at === 'number' ? at : undefined)
    },
    sync: () => engine.sync(),
    changed: () => engine.changed(),
    async restart() { await engine.stop(); engine = make() },
    stop: () => engine.stop(),
  }
}
const task = (id: string, title = id): Edit & { item: Task } => ({ kind: 'tasks', id, item: { ...makeTask({ list: 'first', title, order: 1 }), id } })
const note = (text: string): Edit & { item: Note } => ({ kind: 'notes', id: 'n', item: { id: 'n', order: 1, list: 'first', title: 'Note', blocks: [{ id: 'b', text }] } })
const titles = (data: Data) => data.tasks.map(({ title }) => title).sort()
const texts = (data: Data) => data.notes.map(({ blocks }) => blocks[0].text).sort()

let cloud: FakeCloud, made: { stop: () => Promise<void> }[] = []
const devices = async (count: number) => { const all = []; for (let i = 0; i < count; i++) all.push(await device(cloud)); made.push(...all); return all }
beforeEach(() => { cloud = new FakeCloud() })
afterEach(async () => { vi.useRealTimers(); await Promise.all(made.map((one) => one.stop())); made = [] })

it('joins what two devices already had, without a second first list', async () => {
  const [a, b] = await devices(2)
  await a.save(task('a'), { kind: 'lists', id: 'first', item: { ...FIRST, name: 'Home' } })
  await b.save(task('b'))
  await a.sync(); await b.sync(); await a.sync()
  for (const one of [a, b]) { expect(titles(one.screen)).toEqual(['a', 'b']); expect(one.screen.lists).toMatchObject([{ name: 'Home' }]); expect(titles(await one.local.loadAll())).toEqual(['a', 'b']) }
  expect(a.statuses.at(-1)).toBe('synced')
})

it('hears changes while it listens, deletions too', async () => {
  const [a, b] = await devices(2)
  await a.sync(); await b.sync()
  await a.save(task('x')); await a.sync()
  await vi.waitFor(() => expect(titles(b.screen)).toEqual(['x']))
  await b.save({ kind: 'tasks', id: 'x', item: null }); await b.sync()
  await vi.waitFor(() => expect(titles(a.screen)).toEqual([]))
  expect(titles(await a.local.loadAll())).toEqual([])
})

it('lets the later edit win, whoever syncs first', async () => {
  const [a, b] = await devices(2)
  await a.local.storeEdits([task('x')], Date.now() - 9000); await a.sync(); await b.sync(); await a.restart(); await b.restart()
  await b.local.storeEdits([task('x', 'early')], Date.now() - 2000)
  await a.local.storeEdits([task('x', 'late')], Date.now() - 1000)
  await a.sync(); await b.sync(); await a.sync()
  expect([...cloud.records.values()].find(({ id }) => id === 'x')?.data).toContain('late')
  expect(titles(b.screen)).toEqual(['late'])
  expect(await b.local.pendingCount()).toBe(0)
})

it('agrees on edits made at the same moment', async () => {
  const [a, b] = await devices(2), at = Date.now() - 1000
  await a.local.storeEdits([task('x', 'from a')], at)
  await b.local.storeEdits([task('x', 'from b')], at)
  await a.sync(); await b.sync()
  expect(titles(await b.local.loadAll())).toEqual(['from a'])
  expect(b.statuses.at(-1)).toBe('synced')
})

it.each([[1000, 2000], [2000, 1000]])('keeps both versions of a note written on two devices (%i, %i)', async (first, second) => {
  const [a, b] = await devices(2)
  await a.local.storeEdits([note('start')], Date.now() - 9000); await a.sync(); await b.sync(); await a.restart(); await b.restart()
  await a.local.storeEdits([note('from a')], Date.now() - first)
  await b.local.storeEdits([note('from b')], Date.now() - second)
  await a.sync(); await b.sync(); await a.restart(); await a.sync(); await b.restart(); await b.sync()
  expect(texts(await a.local.loadAll())).toEqual(['from a', 'from b'])
  expect(texts(await b.local.loadAll())).toEqual(['from a', 'from b'])
})

it('makes no copy of a note only one device writes in', async () => {
  const [a] = await devices(1)
  await a.save(note('one')); await a.sync()
  await a.save(note('two')); cloud.loseNextAnswer = true; await a.sync()
  expect(a.statuses.at(-1)).toBe('waiting')
  await a.save(note('three')); await a.restart(); await a.sync()
  await a.save(note('four')); await a.restart(); await a.sync()
  expect(texts(a.screen)).toEqual(['four'])
  expect(cloud.records.size).toBe(2)
})

it('waits without a connection, and sends an edit made while sending', async () => {
  const [a] = await devices(1)
  cloud.online = false
  await a.save(task('x')); await a.sync()
  expect(a.statuses.at(-1)).toBe('waiting')
  cloud.online = true
  const commit = cloud.commit.bind(cloud)
  cloud.commit = async (docs) => { cloud.commit = commit; await commit(docs); await a.save(task('x', 'newer')); a.changed() }
  await a.sync()
  expect(cloud.records.get('x')?.data).toContain('newer')
  expect(await a.local.pendingCount()).toBe(0)
})

it('puts right a clock that is far ahead', async () => {
  const [a] = await devices(1)
  cloud.offset = -5 * 864e5
  await a.save(task('x')); await a.sync()
  expect(a.statuses.at(-1)).toBe('synced')
  expect(cloud.records.get('x')!.editedAt).toBeLessThanOrEqual(Date.now() + cloud.offset + 1000)
})

// The second: the account got so much since that the device no longer hears about its own edit.
it.each([0, 120_000])('keeps an edit made after the clock went an hour ahead and back (%i ms later)', async (later) => {
  const [a, b] = await devices(2)
  await a.save(task('x', 'one'), note('one')); await a.sync()
  await a.save(Date.now() + 36e5, task('x', 'ahead'), note('ahead')); await a.sync()
  cloud.clock += later
  await b.save(task('y')); await b.sync()
  await a.restart(); await a.sync(); await a.restart()
  await a.save(task('x', 'last'), note('last')); await a.sync()
  expect(a.statuses.at(-1)).toBe('synced')
  expect(titles(await a.local.loadAll())).toEqual(['last', 'y'])
  expect(texts(await a.local.loadAll())).toEqual(['last'])
  expect(cloud.records.get('x')?.data).toContain('last')
  expect(cloud.records.get('n')?.data).toContain('last')
})

it('sends an edit that version 1.0.0 brought back to before what it was made on', async () => {
  const [a] = await devices(1)
  await a.save(task('x', 'one')); await a.sync()
  await a.save(Date.now() + 36e5, task('x', 'ahead')); await a.sync()
  await a.save(task('x', 'last')); await a.local.correctFuture(Date.now() - 2 * 864e5)
  await a.restart(); await a.sync()
  expect(titles(await a.local.loadAll())).toEqual(['last'])
  expect(cloud.records.get('x')?.data).toContain('last')
})

it('does not get stuck on an edit from before the clock was put right', async () => {
  const [a, b] = await devices(2)
  await a.save(task('x', 'one')); await b.save(task('y')); await a.sync(); await b.sync(); await a.restart()
  await a.save(Date.now() + 36e5, task('x', 'from a'))
  await b.save(Date.now() + 18e5, task('x', 'from b')); await b.sync()
  cloud.clock += 120_000
  await b.save(task('y', 'later')); await b.sync()
  await a.sync()
  expect(a.statuses.at(-1)).toBe('synced')
  expect(await a.local.pendingCount()).toBe(0)
  for (const one of [a, b]) expect(titles(await one.local.loadAll())).toEqual(['from b', 'later'])
})

it('stops for data from a newer version, and leaves it alone', async () => {
  const [a] = await devices(1)
  cloud.records.set('x', { id: 'x', kind: 'tasks', data: '{}', editedAt: 5, deleted: false, schemaVersion: 99, updatedAt: 1 })
  await a.save(task('y')); await a.sync()
  expect(a.statuses.at(-1)).toBe('updateNeeded')
  expect(cloud.records.size).toBe(1)
})

it('says so when one change is refused, and still sends the others', async () => {
  const [a] = await devices(1)
  const commit = cloud.commit.bind(cloud)
  cloud.commit = async (docs) => { if (docs.some(({ id }) => id === 'bad')) throw new RefusedError(); return commit(docs) }
  await a.save(task('bad'), task('good')); await a.sync()
  expect(a.statuses.at(-1)).toBe('attention')
  expect(cloud.records.has('good')).toBe(true)
})

it('keeps the tasks when the account is forgotten', async () => {
  const [a] = await devices(1)
  await a.save(task('x'), task('y')); await a.sync()
  await a.save({ kind: 'tasks', id: 'y', item: null })
  await a.stop(); await a.local.startOver()
  expect(titles(await a.local.loadAll())).toEqual(['x'])
  expect(await a.local.pendingCount()).toBe(2)
  expect(await a.local.getKnown('cursor')).toBeUndefined()
})

// Mistakes here only show now and then, so it runs with more than one seed.
it.each(Array.from({ length: 30 }, (_, i) => i + 1))('ends the same on three devices after a lot of edits without a connection, seed %i', async (start) => {
  const all = await devices(3), ahead = [0, 0, 0], own = ['', '', '']
  let seed = start * 7919
  const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below
  for (let round = 0; round < 12; round++) {
    for (const [at, one] of all.entries()) {
      // Clocks are changed, and sometimes put right.
      if (!random(4)) ahead[at] = random(2) * random(36e5)
      cloud.clock += random(2) * 120_000
      const save = (edit: Edit) => one.save(Date.now() + ahead[at], edit)
      for (let i = 0; i < 5; i++) { const id = `t${random(12)}`; await save(random(4) ? task(id, `${round}${random(1000)}`) : { kind: 'tasks', id, item: null }) }
      // Nobody else edits this one, so its last version has to stay.
      if (random(2)) await save(task(`own${at}`, own[at] = `own ${round}`))
      cloud.loseNextAnswer = !random(5)
      if (random(3)) await one.sync()
      if (!random(3)) await one.restart()
    }
  }
  cloud.loseNextAnswer = false
  for (let i = 0; i < 3; i++) for (const one of all) { await one.restart(); await one.sync() }
  const ends = await Promise.all(all.map(async (one) => (await one.local.loadAll()).tasks.map(({ id, title }) => `${id} ${title}`).sort()))
  expect(ends[1]).toEqual(ends[0])
  expect(ends[2]).toEqual(ends[0])
  for (const one of all) {
    expect(one.screen.tasks.map(({ id, title }) => `${id} ${title}`).sort()).toEqual(ends[0])
    expect(one.statuses.at(-1)).toBe('synced')
    expect(await one.local.pendingCount()).toBe(0)
  }
  expect(ends[0].filter((line) => line.startsWith('own'))).toEqual(own.flatMap((title, at) => (title ? [`own${at} ${title}`] : [])))
})
