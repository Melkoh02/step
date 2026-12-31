import { describe, expect, it } from 'vitest'
import { added, fromBackup, toBackup } from './backup'
import { cleanItem, COLUMNS, diff, fillOf, FIRST, fitted, inList, makeTask, moveItem, patch } from './data'
import { addDays, daysAway, isDay, sayDay } from './days'
import { readLines, readTask } from './read'
import type { Data, Note } from './types'

const NOW = '2026-07-15' // A Wednesday.
const data = (some: Partial<Data> = {}): Data => ({ lists: [FIRST], goals: [], tasks: [], notes: [], ...some })
const task = (id: string, order = 1, more = {}) => ({ ...makeTask({ list: 'first', title: id, order }), id, ...more })

describe('reading what is typed', () => {
  const due = (text: string) => { const { title, found } = readTask(text, [], NOW); const one = found.find((some) => some.is === 'due'); return [title, one?.is === 'due' && one.due] }
  it.each([
    ['Call Ana tomorrow', 'Call Ana', '2026-07-16'], ['Call today', 'Call', '2026-07-15'], ['Rent next week', 'Rent', '2026-07-22'], ['Pay in 3 days', 'Pay', '2026-07-18'], ['Trip in 2 weeks', 'Trip', '2026-07-29'],
    ['Gym on friday', 'Gym', '2026-07-17'], ['Meet wednesday', 'Meet', '2026-07-22'], ['Taxes 12 jan', 'Taxes', '2027-01-12'], ['Party July 20', 'Party', '2026-07-20'], ['Dentist 3 August', 'Dentist', '2026-08-03'],
  ])('%s', (text, title, day) => expect(due(text)).toEqual([title, day]))
  it('leaves other words alone', () => {
    expect(due('Read about mayonnaise')).toEqual(['Read about mayonnaise', false])
    expect(due('Plan 31 feb')).toEqual(['Plan 31 feb', false])
    expect(readTask('Wow! C# is 5 # 3', [], NOW).found).toEqual([])
  })
  it('finds tags and priority, and keeps what was ignored', () => {
    const { title, found } = readTask('Buy milk #Home #shop !! tomorrow', ['tomorrow'], NOW)
    expect(title).toBe('Buy milk tomorrow')
    expect(found.map((one) => one.raw)).toEqual(['!!', '#home', '#shop'])
  })
  it('cleans pasted lines', () => expect(readLines('- one\n2. two\n\n* [ ] three\r\n[x] four\n12 eggs')).toEqual(['one', 'two', 'three', 'four', '12 eggs']))
})

it('knows days', () => {
  expect([isDay('2026-02-29'), isDay('2028-02-29'), isDay('x')]).toEqual([false, true, false])
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  // Also over a change of the clock.
  expect(daysAway('2026-04-01', '2026-03-01')).toBe(31)
  expect([sayDay(NOW, NOW), sayDay('2026-07-18', NOW), sayDay('2026-08-20', NOW)]).toEqual(['Today', 'Saturday', '20 Aug'])
})

describe('data', () => {
  it('fills a tile as steps get done, and only fully when done', () => {
    const step = (done: boolean) => ({ id: `${done}`, text: '', done })
    expect(fillOf(task('a'))).toBe(0)
    expect(fillOf(task('a', 1, { status: 'doing' }))).toBe(0.5)
    expect(fillOf(task('a', 1, { steps: [step(true), step(true)] }))).toBeLessThan(1)
    expect(fillOf(task('a', 1, { status: 'done', steps: [step(false)] }))).toBe(1)
  })
  it('moves with one changed order, and renumbers when there is no room', () => {
    const items = [task('a', 1), task('b', 2), task('c', 3)]
    const moved = moveItem(items, 'c', 'b')
    expect(moved.map(({ id }) => id)).toEqual(['a', 'c', 'b'])
    expect(diff(data({ tasks: items }), data({ tasks: moved }))).toHaveLength(1)
    let many = items
    for (let i = 0; i < 80; i++) many = moveItem(many, many[2].id, many[1].id)
    expect(new Set(many.map(({ order }) => order)).size).toBe(3)
    expect([...many].sort((a, b) => a.order - b.order)).toEqual(many)
    expect(moveItem(items, 'a', undefined).map(({ id }) => id)).toEqual(['b', 'c', 'a'])
  })
  it('patches back and forth', () => {
    const before = data({ tasks: [task('a', 1), task('b', 2)] }), after = data({ tasks: [{ ...before.tasks[0], title: 'new' }, task('c', 3)] })
    expect(patch(before, diff(before, after))).toEqual(after)
    expect(patch(after, diff(after, before))).toEqual(before)
    // Undoing one field leaves what changed since in another.
    expect(patch(data({ tasks: [{ ...after.tasks[0], note: 'later' }, after.tasks[1]] }), diff(after, before)).tasks[0]).toMatchObject({ title: 'a', note: 'later' })
  })
  it('shows tasks whose list or goal is gone', () => {
    const shown = fitted(data({ tasks: [task('a', 1, { list: 'gone', goal: 'gone', status: 'gone' })], notes: [{ id: 'n', order: 1, list: 'gone', title: '', blocks: [{ id: 'b', task: 'gone' }] }] }))
    expect(shown.tasks[0]).toMatchObject({ list: 'first', goal: '', status: 'doing' })
    expect(shown.notes[0]).toMatchObject({ list: 'first', blocks: [] })
    const good = data({ tasks: [task('a')] })
    expect(fitted(good)).toBe(good)
  })
  it('keeps the stage when a task changes list', () => {
    const other = { ...FIRST, id: 'other', cols: [COLUMNS[0], { id: 'x', name: 'Checking' }, COLUMNS[2]] }
    expect(inList(task('a', 1, { status: 'doing' }), other).status).toBe('x')
    expect(inList(task('a', 1, { status: 'doing' }), { ...other, cols: [COLUMNS[0], COLUMNS[2]] }).status).toBe('todo')
  })
  it('makes sense of broken records', () => {
    expect(cleanItem('tasks', { id: 'a', due: 'soon', pri: 9, tags: 'x', steps: [null, { text: 1 }], order: NaN })).toMatchObject({ id: 'a', due: '', pri: 0, tags: [], order: 1, status: 'todo' })
    expect(cleanItem('lists', { id: 'l', cols: [{ id: 'x', name: 'X' }] })).toMatchObject({ cols: [{ id: 'todo' }, { id: 'x' }, { id: 'done' }] })
    expect(cleanItem('notes', null)).toBeNull()
  })
})

describe('backups', () => {
  const note: Note = { id: 'n', order: 1, list: 'first', title: 'N', blocks: [{ id: 'b', text: 'hi' }, { id: 'c', task: 'a' }] }
  it('come back as they were', () => {
    const all = data({ goals: [{ id: 'g', order: 1, list: 'first', name: 'G' }], tasks: [task('a', 1, { goal: 'g', due: NOW, tags: ['x'] })], notes: [note] })
    expect(fromBackup(toBackup(all)).data).toEqual(all)
  })
  it('refuse other files', () => {
    expect(() => fromBackup('hello')).toThrow('isn’t a Step backup')
    expect(() => fromBackup('null')).toThrow('isn’t a Step backup')
    expect(() => fromBackup('{"app":"step","format":2,"lists":[]}')).toThrow('newer')
  })
  it('add only what is missing', () => {
    const here = data({ tasks: [task('a', 1, { title: 'changed' })] })
    expect(added(here, data({ tasks: [task('a'), task('b', 2)] })).tasks.map(({ title }) => title)).toEqual(['changed', 'b'])
  })
})
