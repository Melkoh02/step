/** Where a task is. The first column is always `todo` and the last `done`; those between are free. */
export type Column = { id: string; name: string }
export type Colour = 'yellow' | 'blue' | 'green' | 'coral' | 'purple' | 'teal' | 'pink' | 'lime'

export type List = { id: string; order: number; name: string; colour: Colour; cols: Column[] }
export type Goal = { id: string; order: number; list: string; name: string }
export type Step = { id: string; text: string; done: boolean }
export type Priority = 0 | 1 | 2
export type Task = {
  id: string
  order: number
  list: string
  title: string
  status: string
  /** A day as yyyy-mm-dd, or nothing. */
  due: string
  pri: Priority
  goal: string
  tags: string[]
  note: string
  steps: Step[]
  /** The day it was done. */
  finished: string
}
/** Part of a note: some text, or a task that also lives in its list. */
export type Block = { id: string; text: string; task?: undefined } | { id: string; task: string; text?: undefined }
export type Note = { id: string; order: number; list: string; title: string; blocks: Block[] }

export type Data = { lists: List[]; goals: Goal[]; tasks: Task[]; notes: Note[] }
export type Kind = keyof Data
export type Item = List | Goal | Task | Note
export const KINDS: Kind[] = ['lists', 'goals', 'tasks', 'notes']

/** One difference: some fields, a whole new record, or without `set` its removal. */
export type Change = { kind: Kind; id: string; set?: Partial<Item>; whole?: boolean }
export type View = 'list' | 'board' | 'table' | 'calendar'
export type Group = 'none' | 'goal' | 'status' | 'due' | 'pri' | 'list'
