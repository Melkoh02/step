import { create } from 'zustand'
import { diff, FIRST, fitted, patch } from './data'
import { today } from './days'
import { narrow } from './narrow'
import type { Change, Colour, Data, Group, Item, View } from './types'

/** How a list is looked at. Remembered for each list, on this device only. */
export type Look = { view: View; group?: Group; hideDone?: boolean; sort?: string; back?: boolean }
export type MenuKind = 'status' | 'due' | 'pri' | 'goal' | 'tags' | 'list' | 'arrange' | 'goalMenu' | 'columnMenu' | 'noteList' | 'into' | 'backup'
export type Menu = { kind: MenuKind; id: string; at: { left: number; right: number; top: number; bottom: number } }
/** What the add field already knows, from the plus of a goal, a column or a day. */
export type Context = { goal?: string; status?: string; due?: string }
export type Notice = { text: string; undo?: Change[]; key: number }

export type Remembered = { place: string; side: boolean; looks: Record<string, Look>; shut: Record<string, boolean>; into: string; backedUp: string }
export type Screen = {
  /** What is stored, and the same made to fit together for showing. */
  data: Data
  shown: Data
  ready: boolean
  today: string
  task: string
  note: string
  reading: boolean
  context: Context
  month: number
  day: string
  menu: Menu | null
  finding: boolean
  account: boolean
  incoming: { data: Data; saved: string } | null
  dragging: string
  notice: Notice | null
  /** Why changes aren't being kept, if they aren't. */
  trouble: string
}

const MEMORY = 'step'
export const PLACES = ['today', 'all', 'notes']
const empty: Data = { lists: [FIRST], goals: [], tasks: [], notes: [] }
const start: Remembered = { place: FIRST.id, side: false, looks: {}, shut: {}, into: '', backedUp: '' }

function remembered(): Remembered {
  try {
    const kept = JSON.parse(localStorage.getItem(MEMORY) ?? '{}')
    return kept && typeof kept === 'object' ? { ...start, ...kept, ...(narrow() && { side: false }) } : start
  } catch {
    return start
  }
}

export const useStep = create<Remembered & Screen>(() => ({
  ...remembered(),
  data: empty, shown: empty, ready: false, today: today(), task: '', note: '', reading: false, context: {}, month: 0, day: today(),
  menu: null, finding: false, account: false, incoming: null, dragging: '', notice: null, trouble: '',
}))
const { getState: get, setState: set } = useStep

useStep.subscribe((s, was) => {
  if (s.place === was.place && s.side === was.side && s.looks === was.looks && s.shut === was.shut && s.into === was.into && s.backedUp === was.backedUp) return
  const { place, side, looks, shut, into, backedUp } = s
  try { localStorage.setItem(MEMORY, JSON.stringify({ place, side, looks, shut, into, backedUp })) } catch { /* Only a convenience. */ }
})

/** Puts data in place, and closes what was open on something that is gone. */
export function setData(data: Data, more: Partial<Remembered & Screen> = {}) {
  const shown = fitted(data)
  const s = { ...get(), ...more }
  set({
    ...more, data, shown,
    task: shown.tasks.some((task) => task.id === s.task) ? s.task : '',
    place: PLACES.includes(s.place) || shown.lists.some((list) => list.id === s.place) ? s.place : shown.lists[0].id,
  })
}

/* Changing things, with a way back */
let past: Change[][] = []
export const forget = () => { past = [] }
export const remember = (undo: Change[]) => { if (undo.length) past = [...past.slice(-49), undo] }

/** Changes the data as one step that can be undone. With `say`, a notice offers to. */
export function change(make: (data: Data) => Partial<Data>, say = '', more: Partial<Remembered & Screen> = {}) {
  const before = get().data
  const after = { ...before, ...make(before) }
  const undo = diff(after, before)
  remember(undo)
  setData(after, more)
  if (say) notify(say, undo)
}
/** The same for typing, which has its own undo in the field. */
export const typed = (make: (data: Data) => Partial<Data>) => setData({ ...get().data, ...make(get().data) })

export function undo(changes = past.at(-1)) {
  if (!changes) return
  past = past.filter((other) => other !== changes)
  setData(patch(get().data, changes), { notice: null })
}
export const edit = <T extends Item>(items: T[], id: string, make: (item: T) => T) => items.map((item) => (item.id === id ? make(item) : item))

let count = 0
export const notify = (text: string, undoing?: Change[]) => set({ notice: { text, undo: undoing?.length ? undoing : undefined, key: ++count } })

/* Finding things */
type S = Remembered & Screen
export const listOf = (s: S, id: string) => s.shown.lists.find((list) => list.id === id) ?? s.shown.lists[0]
export const taskOf = (s: S, id: string) => s.shown.tasks.find((task) => task.id === id)
export const goalOf = (s: S, id: string) => s.shown.goals.find((goal) => goal.id === id)
export const isList = (s: S) => !PLACES.includes(s.place)
export const hasViews = (s: S) => s.place !== 'today' && s.place !== 'notes'
const plain: Look = { view: 'list' }
export const lookOf = (s: S): Look => (s.place === 'today' ? plain : (s.looks[s.place] ?? plain))
export const setLook = (look: Partial<Look>) => set((s) => ({ looks: { ...s.looks, [s.place]: { ...lookOf(s), ...look } } }))
/** Where a new task goes. */
export const target = (s: S) => listOf(s, isList(s) ? s.place : s.into)
export const nextColour = (s: S, all: Colour[]) => all.find((colour) => !s.shown.lists.some((list) => list.colour === colour)) ?? all[s.shown.lists.length % all.length]
