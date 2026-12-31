import { ArrowDown, ArrowUp, Check, Download, Flag, FolderOpen, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { addGoal, colourList, deleteColumn, deleteFinished, deleteGoal, deleteList, finishedHere, goalPart, look, moveColumn, moveGoal, moveList, newGoal, setNoteList, setStatus, setTask, setTaskList } from '../actions'
import { pickBackup, saveBackup } from '../backup'
import { COLOURS } from '../data'
import { addDays, capital, DAYS, isDay, sayDay, toDate } from '../days'
import { narrow } from '../narrow'
import { goalOf, isList, listOf, lookOf, taskOf, useStep, type Menu as Open } from '../store'
import type { Group } from '../types'
import { Tile } from './pieces'
import { groupOf, PRIORITIES } from './words'

const shut = () => useStep.setState({ menu: null })
const Item = ({ on, mark, more, danger, disabled, stay, act, children }: { on?: boolean; mark?: ReactNode; more?: string; danger?: boolean; disabled?: boolean; stay?: boolean; act: () => void; children: ReactNode }) =>
  <button type="button" className={danger ? 'danger' : ''} data-now={!!on} aria-pressed={on} disabled={disabled} onClick={() => { if (!stay) shut(); act() }}>{mark}<span>{children}</span>{more && <small>{more}</small>}{on && <Check />}</button>

function Field({ label, onEnter }: { label: string; onEnter: (text: string) => void }) {
  return (
    <>
      <h4>{label}</h4>
      <input className="field" aria-label={label} placeholder="Name it, press Enter" enterKeyHint="done" onKeyDown={(e) => {
        const text = e.currentTarget.value.trim()
        if (e.key !== 'Enter' || e.nativeEvent.isComposing || !text) return
        e.preventDefault()
        e.currentTarget.value = ''
        onEnter(text)
      }} />
    </>
  )
}

const GROUPS: [Group, string][] = [['none', 'Nothing'], ['goal', 'Goal'], ['status', 'Status'], ['due', 'Date'], ['pri', 'Priority']]

function TaskMenu({ kind, id }: Open) {
  const s = useStep(), task = taskOf(s, id)
  const [day, setDay] = useState(task?.due ?? '')
  if (!task) return null
  const list = listOf(s, task.list)
  switch (kind) {
    case 'status': return list.cols.map((col) => <Item key={col.id} on={col.id === task.status} mark={<Tile colour={list.colour} fill={col.id === 'done' ? 1 : col.id === 'todo' ? 0 : 0.5} />} act={() => setStatus(id, col.id)}>{col.name}</Item>)
    case 'due': return (
      <>
        {([['Today', 0], ['Tomorrow', 1], ['Next week', 7]] as const).map(([name, count]) => { const key = addDays(s.today, count), at = toDate(key); return <Item key={name} on={task.due === key} more={`${capital(DAYS[at.getDay()]).slice(0, 3)} ${at.getDate()}`} act={() => setTask(id, { due: key })}>{name}</Item> })}
        <h4>Another day</h4>
        {/* Typing a year passes through years that aren't meant, so it is stored when the menu closes. */}
        <input className="field" type="date" aria-label="Another day" value={day} onChange={(e) => setDay(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && isDay(day)) { shut(); setTask(id, { due: day }) } }} />
        {isDay(day) && day !== task.due && <Item act={() => setTask(id, { due: day })}>Set to {sayDay(day, s.today)}</Item>}
        {task.due && <><hr /><Item act={() => setTask(id, { due: '' })}>No date</Item></>}
      </>
    )
    case 'pri': return ([0, 1, 2] as const).map((pri) => <Item key={pri} on={task.pri === pri} mark={<b className="bang" style={{ width: 16, textAlign: 'center' }}>{'!'.repeat(pri)}</b>} act={() => setTask(id, { pri })}>{PRIORITIES[pri]}</Item>)
    case 'goal': return (
      <>
        {s.shown.goals.filter((goal) => goal.list === list.id).map((goal) => <Item key={goal.id} on={goal.id === task.goal} mark={<Tile colour={list.colour} fill={goalPart(goal.id)} />} act={() => setTask(id, { goal: goal.id })}>{goal.name}</Item>)}
        {task.goal && <Item act={() => setTask(id, { goal: '' })}>No goal</Item>}
        <Field label="New goal" onEnter={(name) => { shut(); addGoal(name, list.id, (data, goal) => ({ tasks: data.tasks.map((one) => (one.id === id ? { ...one, list: list.id, goal: goal.id } : one)) })) }} />
      </>
    )
    case 'tags': {
      const all = [...new Set(s.shown.tasks.flatMap((one) => one.tags))].sort()
      return (
        <>
          {all.map((tag) => <Item key={tag} stay on={task.tags.includes(tag)} act={() => setTask(id, { tags: task.tags.includes(tag) ? task.tags.filter((one) => one !== tag) : [...task.tags, tag] })}>#{tag}</Item>)}
          <Field label="New tag" onEnter={(text) => setTask(id, { tags: [...new Set([...task.tags, ...text.toLowerCase().split(/[\s,#]+/).filter(Boolean)])] })} />
        </>
      )
    }
    default: return s.shown.lists.map((one) => <Item key={one.id} on={one.id === task.list} mark={<Tile colour={one.colour} fill={1} plain />} act={() => setTaskList(id, one.id)}>{one.name}</Item>)
  }
}

function Arrange() {
  const s = useStep(), { view, hideDone } = lookOf(s), own = isList(s), list = listOf(s, s.place), lists = s.shown.lists, at = lists.indexOf(list), finished = finishedHere(s).length
  return (
    <>
      {view === 'list' && <><h4>Group by</h4>{(own ? GROUPS : [['list', 'List'] as [Group, string], ...GROUPS.slice(1)]).map(([id, name]) => <Item key={id} on={groupOf(s) === id} act={() => look({ group: id })}>{name}</Item>)}<hr /></>}
      <Item on={!hideDone} act={() => look({ hideDone: !hideDone })}>Show finished tasks</Item>
      {own && <><hr /><Item mark={<Flag />} act={newGoal}>New goal</Item><h4>This list</h4><div className="swatches">{COLOURS.map((colour) => <button key={colour} type="button" aria-label={capital(colour)} aria-pressed={list.colour === colour} data-now={list.colour === colour} onClick={() => colourList(list.id, colour)}><Tile colour={colour} fill={list.colour === colour ? 1 : 0.35} /></button>)}</div></>}
      {own && lists.length > 1 && <><Item mark={<ArrowUp />} disabled={at === 0} act={() => moveList(list.id, -1)}>Move up</Item><Item mark={<ArrowDown />} disabled={at === lists.length - 1} act={() => moveList(list.id, 1)}>Move down</Item></>}
      {finished > 0 && <Item danger mark={<Trash2 />} act={deleteFinished}>Delete {finished} finished</Item>}
      {own && lists.length > 1 && <Item danger mark={<Trash2 />} act={() => deleteList(list.id)}>Delete list</Item>}
    </>
  )
}

function Content(menu: Open) {
  const s = useStep(), { kind, id } = menu
  if (kind === 'arrange') return <Arrange />
  if (kind === 'backup') return <><Item mark={<Download />} act={saveBackup}>Save a backup</Item><Item mark={<FolderOpen />} act={pickBackup}>Open a backup</Item></>
  if (kind === 'into') return s.shown.lists.map((list) => <Item key={list.id} on={list.id === listOf(s, s.into).id} mark={<Tile colour={list.colour} fill={1} plain />} act={() => useStep.setState({ into: list.id })}>{list.name}</Item>)
  if (kind === 'noteList') { const note = s.shown.notes.find((one) => one.id === id); return s.shown.lists.map((list) => <Item key={list.id} on={list.id === note?.list} mark={<Tile colour={list.colour} fill={1} plain />} act={() => setNoteList(id, list.id)}>{list.name}</Item>) }
  if (kind === 'goalMenu') {
    const all = s.shown.goals.filter((goal) => goal.list === goalOf(s, id)?.list), at = all.findIndex((goal) => goal.id === id)
    return <><Item mark={<ArrowUp />} disabled={at <= 0} act={() => moveGoal(id, -1)}>Move up</Item><Item mark={<ArrowDown />} disabled={at === all.length - 1} act={() => moveGoal(id, 1)}>Move down</Item><hr /><Item danger mark={<Trash2 />} act={() => deleteGoal(id)}>Delete goal, keep tasks</Item></>
  }
  if (kind === 'columnMenu') {
    const { cols } = listOf(s, s.place), at = cols.findIndex((col) => col.id === id)
    if (at < 1) return null
    return <><Item disabled={at === 1} act={() => moveColumn(s.place, id, -1)}>Move left</Item><Item disabled={at === cols.length - 2} act={() => moveColumn(s.place, id, 1)}>Move right</Item><hr /><Item danger mark={<Trash2 />} act={() => deleteColumn(s.place, id)}>Delete column, keep tasks</Item></>
  }
  return <TaskMenu {...menu} />
}

const LABELS: Record<Open['kind'], string> = { status: 'Status', due: 'Date', pri: 'Priority', goal: 'Goal', tags: 'Tags', list: 'List', arrange: 'Arrange', goalMenu: 'Goal', columnMenu: 'Column', noteList: 'List', into: 'List', backup: 'Backup' }

export function Menu({ menu }: { menu: Open }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current!, { at } = menu, was = document.activeElement as HTMLElement | null
    if (!narrow()) {
      const height = el.offsetHeight, below = at.bottom + 6
      el.style.left = `${Math.max(8, Math.min(at.left, innerWidth - el.offsetWidth - 8))}px`
      el.style.top = `${below + height > innerHeight - 8 ? Math.max(8, at.top - height - 6) : below}px`
    }
    ;(el.querySelector<HTMLElement>('[data-now=true]') ?? el.querySelector<HTMLElement>('button:not([disabled]), input'))?.focus({ preventScroll: true })
    return () => { if (el.contains(document.activeElement) || document.activeElement === document.body) was?.focus({ preventScroll: true }) }
  }, [menu])
  return (
    <>
      <div className="cover" onClick={shut} />
      <div className="menu" role="dialog" aria-label={LABELS[menu.kind]} ref={box} onKeyDown={(e) => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
        if (e.key === 'Tab' || (step && !(e.target as Element).matches('[type=date]'))) {
          const all = [...box.current!.querySelectorAll<HTMLElement>('button:not([disabled]), input')], by = step ?? (e.shiftKey ? -1 : 1), next = all.indexOf(document.activeElement as HTMLElement) + by
          // Tab goes through the parts of a date itself.
          if (e.key === 'Tab' && (e.target as Element).matches('[type=date]')) return
          e.preventDefault()
          all[(next + all.length) % all.length]?.focus()
        }
      }}><Content {...menu} /></div>
    </>
  )
}
