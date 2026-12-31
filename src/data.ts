import { isDay, today } from './days'
import { KINDS, type Block, type Change, type Colour, type Column, type Data, type Goal, type Item, type Kind, type List, type Note, type Priority, type Step, type Task } from './types'

export const HEX: Record<Colour, string> = { yellow: '#f0c64a', blue: '#74b8ee', green: '#79cf9f', coral: '#f39a7d', purple: '#c3a6f2', teal: '#6fd0d6', pink: '#ee8597', lime: '#bfd06c' }
export const COLOURS = Object.keys(HEX) as Colour[]
export const COLUMNS: Column[] = [{ id: 'todo', name: 'To do' }, { id: 'doing', name: 'Doing' }, { id: 'done', name: 'Done' }]
/** The list everyone starts with. It has the same id on every device, so signing in on a second one doesn't make a second list. */
export const FIRST: List = { id: 'first', order: 1, name: 'To do', colour: 'yellow', cols: COLUMNS }

export const newId = () => crypto.randomUUID()
export const lastOrder = (items: { order: number }[]) => items.reduce((top, item) => Math.max(top, item.order), 0) + 1
export const makeTask = (task: Partial<Task> & { list: string; title: string; order: number }): Task =>
  ({ id: newId(), status: 'todo', due: '', pri: 0, goal: '', tags: [], note: '', steps: [], finished: '', ...task })

/* What a task is */
export const isDone = (task: Task) => task.status === 'done'
export type Stage = 'todo' | 'doing' | 'done'
export const stageOf = (task: Task): Stage => (task.status === 'done' || task.status === 'todo' ? task.status : 'doing')
/** The column of this list for a stage, for lists that name theirs differently. */
export const columnFor = (list: List, stage: string) => list.cols.find((col) => col.id === stage)?.id ?? (list.cols.length > 2 ? list.cols[1].id : 'todo')
export const stepsDone = (task: Task) => task.steps.filter((step) => step.done).length
export const partDone = (tasks: Task[]) => (tasks.length ? tasks.filter(isDone).length / tasks.length : 0)

/** How full the tile is, from 0 to 1. Full only when it is done. */
export function fillOf(task: Task) {
  if (isDone(task)) return 1
  const part = task.steps.length ? (stepsDone(task) / task.steps.length) * 0.88 : 0
  if (stageOf(task) === 'todo') return part
  return Math.max(part, task.steps.length ? 0.2 : 0.5)
}

export function withStatus(task: Task, status: string): Task {
  if (task.status === status) return task
  return { ...task, status, finished: status === 'done' ? today() : '' }
}
export const reopened = (task: Task, list: List) => withStatus(task, stepsDone(task) ? columnFor(list, 'doing') : 'todo')
export const inList = (task: Task, list: List): Task => (task.list === list.id ? task : { ...task, list: list.id, goal: '', status: columnFor(list, task.status) })

/** An order between two neighbours. */
export const between = (before: number | undefined, after: number | undefined) =>
  before === undefined ? (after ?? 2) - 1 : after === undefined ? before + 1 : (before + after) / 2

/** Puts an item before another, or at the end, and changes as few orders as it can. */
export function moveItem<T extends { id: string; order: number }>(items: T[], id: string, before: string | undefined): T[] {
  const item = items.find((other) => other.id === id)
  if (!item || before === id) return items
  const rest = items.filter((other) => other !== item)
  const found = before ? rest.findIndex((other) => other.id === before) : -1
  const at = found < 0 ? rest.length : found
  const order = between(rest[at - 1]?.order, rest[at]?.order)
  const placed = [...rest.slice(0, at), { ...item, order }, ...rest.slice(at)]
  // Halving a gap again and again runs out of room in the end.
  const tight = (at > 0 && order - rest[at - 1].order < 1e-7) || (at < rest.length && rest[at].order - order < 1e-7)
  return tight ? placed.map((other, i) => ({ ...other, order: i + 1 })) : placed
}

/* Comparing and patching */
export function diff(before: Data, after: Data): Change[] {
  const changes: Change[] = []
  for (const kind of KINDS) {
    if (before[kind] === after[kind]) continue
    const old = new Map((before[kind] as Item[]).map((item) => [item.id, item]))
    for (const item of after[kind] as Item[]) {
      const was = old.get(item.id)
      old.delete(item.id)
      if (!was) changes.push({ kind, id: item.id, set: item, whole: true })
      else if (was !== item) {
        const set = Object.fromEntries(Object.entries(item).filter(([key, value]) => (was as Record<string, unknown>)[key] !== value))
        if (Object.keys(set).length) changes.push({ kind, id: item.id, set })
      }
    }
    for (const id of old.keys()) changes.push({ kind, id })
  }
  return changes
}

const byOrder = (a: Item, b: Item) => a.order - b.order || (a.id < b.id ? -1 : 1)

export function patch(data: Data, changes: Change[]): Data {
  const next = { ...data }
  for (const kind of KINDS) {
    const some = changes.filter((change) => change.kind === kind)
    if (!some.length) continue
    const items = new Map((data[kind] as Item[]).map((item) => [item.id, item]))
    for (const { id, set, whole } of some) {
      const was = items.get(id)
      if (!set) items.delete(id)
      else if (whole) items.set(id, set as Item)
      else if (was) items.set(id, { ...was, ...set } as Item)
    }
    ;(next as Record<Kind, Item[]>)[kind] = [...items.values()].sort(byOrder)
  }
  return next
}

/* Checking what comes from a file, another version or another device */
type Raw = Record<string, unknown>
const text = (value: unknown, or = '') => (typeof value === 'string' ? value : or)
const number = (value: unknown, or: number) => (typeof value === 'number' && Number.isFinite(value) ? value : or)
const rows = (value: unknown) => (Array.isArray(value) ? value.filter((row): row is Raw => !!row && typeof row === 'object') : [])
const idOf = (raw: Raw) => text(raw.id) || newId()

function columns(value: unknown): Column[] {
  const middle = rows(value).map((raw) => ({ id: text(raw.id), name: text(raw.name) })).filter((col, i, all) => col.id && all.findIndex((other) => other.id === col.id) === i)
  if (!middle.length) return COLUMNS
  const named = (id: string, or: string) => ({ id, name: middle.find((col) => col.id === id)?.name || or })
  return [named('todo', 'To do'), ...middle.filter((col) => col.id !== 'todo' && col.id !== 'done'), named('done', 'Done')]
}

const CLEAN: { [K in Kind]: (raw: Raw) => Data[K][number] } = {
  lists: (raw): List => ({ id: idOf(raw), order: number(raw.order, 1), name: text(raw.name, 'List'), colour: COLOURS.find((name) => name === raw.colour) ?? 'yellow', cols: columns(raw.cols) }),
  goals: (raw): Goal => ({ id: idOf(raw), order: number(raw.order, 1), list: text(raw.list), name: text(raw.name, 'Goal') }),
  tasks: (raw): Task => ({
    id: idOf(raw), order: number(raw.order, 1), list: text(raw.list), title: text(raw.title), status: text(raw.status) || 'todo', due: isDay(raw.due) ? raw.due : '',
    pri: ([1, 2].includes(raw.pri as number) ? raw.pri : 0) as Priority, goal: text(raw.goal), tags: Array.isArray(raw.tags) ? raw.tags.filter((tag) => typeof tag === 'string') : [], note: text(raw.note),
    steps: rows(raw.steps).map((step): Step => ({ id: idOf(step), text: text(step.text), done: step.done === true })), finished: isDay(raw.finished) ? raw.finished : '',
  }),
  notes: (raw): Note => ({
    id: idOf(raw), order: number(raw.order, 1), list: text(raw.list), title: text(raw.title),
    blocks: rows(raw.blocks).map((block): Block => (typeof block.task === 'string' ? { id: idOf(block), task: block.task } : { id: idOf(block), text: text(block.text) })),
  }),
}
export const cleanItem = (kind: Kind, raw: unknown): Item | null => (raw && typeof raw === 'object' ? CLEAN[kind](raw as Raw) : null)

/**
 * Makes records fit together for showing. Another device may have deleted a list or a goal that
 * something here still points at, or its list may simply not have arrived yet. Nothing gets lost:
 * it shows in the first list until it is moved. What is stored doesn't change.
 */
export function fitted(data: Data): Data {
  const lists = data.lists.length ? data.lists : [FIRST]
  const byId = new Map(lists.map((list) => [list.id, list]))
  const goals = data.goals.filter((goal) => byId.has(goal.list))
  const goalIds = new Map(goals.map((goal) => [goal.id, goal]))
  let same = lists === data.lists && goals.length === data.goals.length
  const tasks = data.tasks.map((task) => {
    const list = byId.get(task.list) ?? lists[0]
    const goal = goalIds.get(task.goal)?.list === list.id ? task.goal : ''
    const status = list.cols.some((col) => col.id === task.status) ? task.status : columnFor(list, 'doing')
    if (list.id === task.list && goal === task.goal && status === task.status) return task
    same = false
    return { ...task, list: list.id, goal, status }
  })
  const taskIds = new Set(tasks.map((task) => task.id))
  const notes = data.notes.map((note) => {
    const blocks = note.blocks.filter((block) => block.task === undefined || taskIds.has(block.task))
    if (byId.has(note.list) && blocks.length === note.blocks.length) return note
    same = false
    return { ...note, list: byId.has(note.list) ? note.list : lists[0].id, blocks }
  })
  return same ? data : { lists, goals, tasks, notes }
}
