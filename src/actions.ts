/* What people can do to their tasks, goals, lists and notes. */
import { flushSync } from 'react-dom'
import { between, columnFor, COLOURS, COLUMNS, diff, inList, isDone, lastOrder, makeTask, moveItem, newId, partDone, reopened, withStatus } from './data'
import { today } from './days'
import { narrow } from './narrow'
import { readLines, readTask } from './read'
import { change, edit, goalOf, isList, listOf, lookOf, nextColour, notify, remember, setData, setLook, target, taskOf, typed, useStep, type Context, type Menu, type Screen } from './store'
import type { Block, Data, Goal, List, Note, Step, Task } from './types'

const { getState: get, setState: set } = useStep

/** Focuses a field that only exists after the change. Done in one go, so phones show the keyboard. */
export function thenFocus(id: string, work: () => void, all = false) {
  flushSync(work)
  const field = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null
  field?.focus({ preventScroll: !narrow() })
  if (all) field?.select?.()
}
const focusAdd = () => document.getElementById('new')?.focus({ preventScroll: true })

/* Getting around */
export const go = (place: string) => set({ place, task: '', reading: false, context: {}, menu: null, ...(narrow() && { side: false }) })
export const look = (look: Parameters<typeof setLook>[0]) => { setLook(look); if (look.view) set({ context: {}, ...(narrow() && { task: '' }) }) }
export const openTask = (id: string) => set((s) => ({ task: s.task === id && !narrow() ? '' : id, ...(narrow() && { side: false }) }))
export const openMenu = (kind: Menu['kind'], id: string, anchor: Element) => { const { left, right, top, bottom } = anchor.getBoundingClientRect(); set({ menu: { kind, id, at: { left, right, top, bottom } } }) }

/* Tasks */
const task = (id: string, make: (task: Task) => Task) => (data: Data) => ({ tasks: edit(data.tasks, id, make) })
/** The task as it is shown, for when what is stored no longer fits its list. */
const fit = (id: string) => { const shown = taskOf(get(), id); return (stored: Task): Task => (shown ? { ...stored, list: shown.list, goal: shown.goal, status: shown.status } : stored) }

export function addTasks(lines: string[], ignored: string[] = []) {
  const s = get()
  const list = target(s)
  let order = lastOrder(s.data.tasks)
  const made = lines.map((line) => readTask(line, ignored)).filter(({ title }) => title).map(({ title, found }) => {
    const fresh = makeTask({ list: list.id, title, order: order++, due: s.context.due ?? (s.place === 'today' ? today() : ''), goal: s.context.goal ?? '', status: s.context.status ? columnFor(list, s.context.status) : 'todo' })
    for (const one of found) {
      if (one.is === 'due') fresh.due = one.due
      else if (one.is === 'pri') fresh.pri = one.pri
      else if (!fresh.tags.includes(one.tag)) fresh.tags.push(one.tag)
    }
    // A goal decides the list.
    const goal = goalOf(s, fresh.goal)
    if (goal) fresh.list = goal.list
    return isDone(fresh) ? { ...fresh, finished: today() } : fresh
  })
  if (!made.length) return []
  change((data) => ({ tasks: [...data.tasks, ...made] }), made.length > 1 ? `Added ${made.length} tasks` : '')
  return made
}
export const pasteTasks = (text: string) => { const lines = readLines(text); return lines.length > 1 && addTasks(lines).length > 0 }

export function toggleTask(id: string) {
  const s = get(), was = taskOf(s, id)
  if (!was) return
  const done = !isDone(was)
  change(task(id, (one) => (done ? withStatus(fit(id)(one), 'done') : reopened(fit(id)(one), listOf(s, was.list)))), done && (lookOf(s).hideDone || narrow()) ? 'Done' : '')
}
export const setStatus = (id: string, status: string) => change(task(id, (one) => withStatus(fit(id)(one), columnFor(listOf(get(), taskOf(get(), id)?.list ?? ''), status))))
export const setTask = (id: string, some: Partial<Task>) => change(task(id, (one) => ({ ...fit(id)(one), ...some })))
export const typeTask = (id: string, some: Partial<Task>) => typed(task(id, (one) => ({ ...one, ...some })))
export function setTaskList(id: string, list: string) {
  const to = listOf(get(), list)
  change(task(id, (one) => inList(fit(id)(one), to)), `Moved to ${to.name}`)
}
/** Notes keep the words of a task that is deleted. */
const wordsLeft = (notes: Note[], gone: Map<string, string>) => notes.map((note) => (note.blocks.some((block) => block.task !== undefined && gone.has(block.task)) ? { ...note, blocks: joined(note.blocks.map((block) => (block.task !== undefined && gone.has(block.task) ? { id: block.id, text: gone.get(block.task)! } : block))) } : note))
const without = (data: Data, tasks: Task[]) => {
  const gone = new Map(tasks.map(({ id, title }) => [id, title]))
  return { tasks: data.tasks.filter(({ id }) => !gone.has(id)), notes: wordsLeft(data.notes, gone) }
}
export const deleteTask = (id: string) => { const was = taskOf(get(), id); if (was) change((data) => without(data, [was]), 'Task deleted') }
export const finishedHere = (s = get()) => s.shown.tasks.filter((one) => isDone(one) && (!isList(s) || one.list === s.place))
export function deleteFinished() {
  const some = finishedHere()
  change((data) => without(data, some), `Deleted ${some.length} finished ${some.length === 1 ? 'task' : 'tasks'}`)
}

/* Steps */
const steps = (id: string, make: (steps: Step[]) => Step[]) => task(id, (one) => ({ ...one, steps: make(one.steps) }))
export const addSteps = (id: string, texts: string[]) => change(steps(id, (all) => [...all, ...texts.map((text) => ({ id: newId(), text, done: false }))]))
export const typeStep = (id: string, step: string, text: string) => typed(steps(id, (all) => all.map((one) => (one.id === step ? { ...one, text } : one))))
export const deleteStep = (id: string, step: string) => change(steps(id, (all) => all.filter((one) => one.id !== step)))
export function toggleStep(id: string, step: string) {
  const s = get(), was = taskOf(s, id)
  if (!was) return
  const next = was.steps.map((one) => (one.id === step ? { ...one, done: !one.done } : one))
  const all = next.every((one) => one.done)
  const list = listOf(s, was.list)
  const status = all ? 'done' : was.status === 'todo' && next.some((one) => one.done) ? columnFor(list, 'doing') : isDone(was) ? columnFor(list, 'doing') : was.status
  change(task(id, (one) => withStatus({ ...fit(id)(one), steps: next }, status)), all && !isDone(was) ? 'Every step is done, so the task is too' : '')
}
export function stepToTask(id: string, step: string) {
  const was = taskOf(get(), id), one = was?.steps.find((other) => other.id === step)
  if (!was || !one) return
  change((data) => {
    const at = data.tasks.findIndex((other) => other.id === id)
    const made = makeTask({ list: was.list, goal: was.goal, title: one.text || 'Untitled', status: one.done ? 'done' : 'todo', finished: one.done ? today() : '', order: between(data.tasks[at].order, data.tasks[at + 1]?.order) })
    return { tasks: [...edit(data.tasks, id, (other) => ({ ...other, steps: other.steps.filter((some) => some !== one && some.id !== step) })), made].sort((a, b) => a.order - b.order) }
  }, 'Now a task of its own')
}
export function taskToGoal(id: string) {
  const s = get(), was = taskOf(s, id)
  if (!was) return
  const goal: Goal = { id: newId(), order: lastOrder(s.data.goals), list: was.list, name: was.title || 'Goal' }
  change((data) => {
    const at = data.tasks.findIndex((one) => one.id === id), low = data.tasks[at].order, high = data.tasks[at + 1]?.order ?? low + 1
    const made = was.steps.map((step, i) => makeTask({ list: was.list, goal: goal.id, title: step.text || 'Untitled', status: step.done ? 'done' : 'todo', finished: step.done ? today() : '', due: step.done ? '' : was.due, order: low + ((high - low) * i) / was.steps.length }))
    // What was written about it becomes a note, so no words get lost.
    const notes = was.note.trim() ? [...data.notes, { id: newId(), order: lastOrder(data.notes), list: was.list, title: goal.name, blocks: [{ id: newId(), text: was.note }] }] : data.notes
    return { goals: [...data.goals, goal], tasks: [...data.tasks.slice(0, at), ...made, ...data.tasks.slice(at + 1)], notes: wordsLeft(notes, new Map([[id, was.title]])) }
  }, `${goal.name} is a goal now${was.note.trim() ? ', and its note is in Notes' : ''}`, { task: '', place: was.list, looks: { ...s.looks, [was.list]: { ...s.looks[was.list], view: 'list', group: undefined } } })
}

/* Goals */
export function addGoal(name: string, list: string, more?: (data: Data, goal: Goal) => Partial<Data>) {
  const goal: Goal = { id: newId(), order: lastOrder(get().data.goals), list, name }
  change((data) => ({ goals: [...data.goals, goal], ...more?.(data, goal) }))
  return goal
}
export function newGoal() {
  const { place } = get()
  let id = ''
  thenFocus('-', () => { set({ menu: null }); id = addGoal('New goal', place).id; setLook({ view: 'list', group: 'goal' }) })
  const field = document.getElementById(`goal-${id}`) as HTMLInputElement | null
  field?.focus()
  field?.select()
}
export const typeGoal = (id: string, name: string) => typed((data) => ({ goals: edit(data.goals, id, (goal) => ({ ...goal, name })) }))
export const moveGoal = (id: string, by: -1 | 1) => change((data) => {
  const here = data.goals.filter((goal) => goal.list === goalOf(get(), id)?.list), at = here.findIndex((goal) => goal.id === id)
  return { goals: moveItem(data.goals, id, by < 0 ? here[at - 1]?.id : here[at + 2]?.id) }
})
export const deleteGoal = (id: string) => change((data) => ({ goals: data.goals.filter((goal) => goal.id !== id), tasks: data.tasks.map((one) => (one.goal === id ? { ...one, goal: '' } : one)) }), 'Goal deleted. Its tasks are still here')
export const fold = (id: string) => set((s) => ({ shut: { ...s.shut, [id]: !s.shut[id] } }))
export const goalPart = (id: string) => partDone(get().shown.tasks.filter((one) => one.goal === id))

/* Lists and columns */
export function newList() {
  const s = get()
  const list: List = { id: newId(), order: lastOrder(s.data.lists), name: 'New list', colour: nextColour(s, COLOURS), cols: COLUMNS }
  thenFocus('list-title', () => change((data) => ({ lists: [...data.lists, list] }), '', { place: list.id, task: '', menu: null, context: {}, ...(narrow() ? { side: false } : { side: true }) }), true)
}
const list = (id: string, make: (list: List) => List) => (data: Data) => ({ lists: edit(data.lists, id, make) })
export const typeList = (id: string, name: string) => typed(list(id, (one) => ({ ...one, name })))
export const colourList = (id: string, colour: List['colour']) => change(list(id, (one) => ({ ...one, colour })))
export const moveList = (id: string, by: -1 | 1) => change((data) => { const at = data.lists.findIndex((one) => one.id === id); return { lists: moveItem(data.lists, id, by < 0 ? data.lists[at - 1]?.id : data.lists[at + 2]?.id) } })
export function deleteList(id: string) {
  const { name } = listOf(get(), id)
  change((data) => ({ lists: data.lists.filter((one) => one.id !== id), goals: data.goals.filter((one) => one.list !== id), tasks: data.tasks.filter((one) => one.list !== id), notes: data.notes.filter((one) => one.list !== id) }), `${name} deleted`)
}
export function newColumn(at: string) {
  const id = newId()
  thenFocus(`column-${id}`, () => change(list(at, (one) => ({ ...one, cols: [...one.cols.slice(0, -1), { id, name: 'New column' }, one.cols.at(-1)!] }))), true)
}
export const typeColumn = (at: string, id: string, name: string) => typed(list(at, (one) => ({ ...one, cols: one.cols.map((col) => (col.id === id ? { ...col, name } : col)) })))
export const moveColumn = (at: string, id: string, by: -1 | 1) => change(list(at, (one) => {
  const from = one.cols.findIndex((col) => col.id === id), to = from + by, cols = [...one.cols]
  ;[cols[from], cols[to]] = [cols[to], cols[from]]
  return { ...one, cols }
}))
/** Its tasks go to the column before it. */
export const deleteColumn = (at: string, id: string) => change((data) => {
  const cols = listOf(get(), at).cols, to = cols[cols.findIndex((col) => col.id === id) - 1].id
  return { ...list(at, (one) => ({ ...one, cols: one.cols.filter((col) => col.id !== id) }))(data), tasks: data.tasks.map((one) => (one.list === at && one.status === id ? { ...one, status: to } : one)) }
}, 'Column deleted. Its tasks moved one back')

/* Moving by dragging. The task moves while it is dragged, and that counts as one step. */
let from: Data | null = null
export function dragStart(id: string) { from = get().data; set({ dragging: id }) }
export function dragTo(id: string, drop: string, before: string | undefined) {
  const s = get(), [key, ...rest] = drop.split(':'), value = rest.join(':'), was = taskOf(s, id)
  if (!was) return
  const make = (one: Task): Task => {
    const t = fit(id)(one)
    if (key === 'status') return withStatus(t, columnFor(listOf(s, t.list), value))
    if (key === 'due') return { ...t, due: value }
    if (key === 'pri') return { ...t, pri: +value as Task['pri'] }
    if (key === 'list') return inList(t, listOf(s, value))
    if (key === 'goal') { const goal = goalOf(s, value); return { ...(goal ? inList(t, listOf(s, goal.list)) : t), goal: value } }
    return t
  }
  setData({ ...s.data, tasks: moveItem(edit(s.data.tasks, id, make), id, before) })
}
export function dragEnd(kept: boolean) {
  if (from && kept) remember(diff(get().data, from))
  else if (from) setData(from)
  from = null
  set({ dragging: '' })
}

/* Notes. A note is text, with tasks in between. */
export function joined(blocks: Block[]): Block[] {
  const all: Block[] = []
  for (const block of blocks) {
    const last = all.at(-1)
    if (last?.text !== undefined && block.text !== undefined) all[all.length - 1] = { id: last.id, text: last.text && block.text ? `${last.text}\n${block.text}` : last.text || block.text }
    else all.push(block)
  }
  return all.length ? all : [{ id: newId(), text: '' }]
}
const note = (id: string, make: (note: Note) => Note) => (data: Data) => ({ notes: edit(data.notes, id, make) })
export function newNote() {
  const s = get()
  const made: Note = { id: newId(), order: Math.min(1, ...s.data.notes.map(({ order }) => order)) - 1, list: target(s).id, title: '', blocks: [{ id: newId(), text: '' }] }
  thenFocus('note-title', () => change((data) => ({ notes: [made, ...data.notes] }), '', { place: 'notes', note: made.id, reading: true, menu: null, task: '' }))
}
export const typeNote = (id: string, title: string) => typed(note(id, (one) => ({ ...one, title })))
export const setNoteList = (id: string, to: string) => change((data) => {
  const own = new Set(data.notes.find((one) => one.id === id)?.blocks.map((block) => block.task)), list = listOf(get(), to)
  return { ...note(id, (one) => ({ ...one, list: to }))(data), tasks: data.tasks.map((one) => (own.has(one.id) ? inList(one, list) : one)) }
}, `Moved to ${listOf(get(), to).name}`)
export const deleteNote = (id: string) => change((data) => ({ notes: data.notes.filter((one) => one.id !== id) }), 'Note deleted. Its tasks are still in their list', { reading: false })
const block = (id: string, on: string, make: (block: Block) => Block[]) => (data: Data) => note(id, (one) => ({ ...one, blocks: joined(one.blocks.flatMap((some) => (some.id === on ? make(some) : [some]))) }))(data)

const BOX = /^\s*(?:[-*]\s+)?\[ ?\]\s/
export function typeBlock(id: string, on: string, text: string) {
  const at = text.split('\n').findIndex((line) => BOX.test(line))
  if (at < 0) return typed(note(id, (one) => ({ ...one, blocks: one.blocks.map((some) => (some.id === on ? { id: on, text } : some)) })))
  typed(note(id, (one) => ({ ...one, blocks: one.blocks.map((some) => (some.id === on ? { id: on, text } : some)) })))
  lineToTask(id, on, at)
}
/** Makes one line of a text a task, and puts the cursor in it. */
export function lineToTask(id: string, on: string, at: number) {
  const one = get().shown.notes.find((some) => some.id === id), text = one?.blocks.find((some) => some.id === on)?.text
  if (!one || text === undefined) return
  const lines = text.split('\n'), before = lines.slice(0, at), after = lines.slice(at + 1)
  const made = makeTask({ list: one.list, title: (lines[at] ?? '').replace(BOX, '').trim(), order: lastOrder(get().data.tasks) }), box = newId()
  thenFocus(`block-${box}`, () => change((data) => ({
    ...block(id, on, () => [...(before.length ? [{ id: on, text: before.join('\n') }] : []), { id: box, task: made.id }, ...(after.length ? [{ id: before.length ? newId() : on, text: after.join('\n') }] : [])])(data),
    tasks: [...data.tasks, made],
  })))
  ;(document.getElementById(`block-${box}`) as HTMLTextAreaElement | null)?.setSelectionRange(made.title.length, made.title.length)
}
/** Enter in a task: another one after it, or back to text when it is empty. */
export function nextTask(id: string, on: string, before: string, after: string) {
  const one = get().shown.notes.find((some) => some.id === id), here = one?.blocks.find((some) => some.id === on)
  if (!one || here?.task === undefined) return
  if (!before && !after) return taskToText(id, on)
  const made = makeTask({ list: one.list, title: after, order: lastOrder(get().data.tasks) }), box = newId()
  thenFocus(`block-${box}`, () => change((data) => ({ ...block(id, on, (some) => [some, { id: box, task: made.id }])(data), tasks: [...edit(data.tasks, here.task!, (some) => ({ ...some, title: before })), made] })))
  ;(document.getElementById(`block-${box}`) as HTMLTextAreaElement | null)?.setSelectionRange(0, 0)
}
/** The line stays, but it is no longer something to do. */
export function taskToText(id: string, on: string) {
  const one = get().shown.notes.find((some) => some.id === id), at = one?.blocks.findIndex((some) => some.id === on) ?? -1, here = one?.blocks[at]
  if (!one || here?.task === undefined) return
  const was = taskOf(get(), here.task), text = was?.title ?? '', before = one.blocks[at - 1]
  const into = before?.text !== undefined ? before.id : on, caret = before?.text ? before.text.length + 1 : 0
  thenFocus(`block-${into}`, () => change((data) => {
    const blocks = one.blocks.map((some) => (some.id === on ? { id: on, text } : some))
    // An empty line is kept as a new line to write on.
    if (before?.text && !text) blocks.splice(at - 1, 2, { id: before.id, text: `${before.text}\n` })
    return { tasks: data.tasks.filter((some) => some.id !== here.task), ...note(id, (some) => ({ ...some, blocks: joined(blocks) }))(data) }
  }))
  ;(document.getElementById(`block-${into}`) as HTMLTextAreaElement | null)?.setSelectionRange(caret, caret)
}
/** Writes on below the last line. */
export function writeOn(id: string) {
  const last = get().shown.notes.find((some) => some.id === id)?.blocks.at(-1)
  if (last?.text !== undefined) return document.getElementById(`block-${last.id}`)?.focus()
  const fresh = newId()
  thenFocus(`block-${fresh}`, () => typed(note(id, (one) => ({ ...one, blocks: [...one.blocks, { id: fresh, text: '' }] }))))
}

export function addWith(context: Context) { flushSync(() => set({ context })); focusAdd() }
export const close = (some: Partial<Screen>) => set(some)
export { focusAdd, notify }
