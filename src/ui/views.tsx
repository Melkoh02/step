import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Plus } from 'lucide-react'
import { addWith, fold, look, newColumn, openMenu, openTask, typeColumn, typeGoal } from '../actions'
import { COLUMNS, fillOf, HEX, isDone, partDone, stageOf, stepsDone } from '../data'
import { addDays, capital, DAYS, daysAway, MONTHS, sayDay, toDate, toKey } from '../days'
import { useNarrow } from '../narrow'
import { goalOf, isList, listOf, lookOf, target, useStep, type MenuKind, type Remembered, type Screen } from '../store'
import type { Goal, Task } from '../types'
import { Card, Due, Open, Row, Tick, Tile } from './pieces'
import { doneClass, groupOf, PRIORITIES } from './words'

type S = Remembered & Screen
const here = (s: S) => (isList(s) ? s.shown.tasks.filter((task) => task.list === s.place) : s.shown.tasks)
const visible = (s: S) => (lookOf(s).hideDone ? here(s).filter((task) => !isDone(task)) : here(s))

function Empty() {
  const { colour } = useStep(target)
  return (
    <div className="empty">
      <div className="stairs">{[0.25, 0.6, 1].map((fill) => <Tile key={fill} colour={colour} fill={fill} />)}</div>
      <strong>Nothing here yet</strong>
      <span>Type a task and press Enter. Paste several lines to add them all.</span>
    </div>
  )
}

/* List */
type Part = { key: string; name?: string; goal?: Goal; drop?: string; items: Task[] }
const byDue = (a: Task, b: Task) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.order - b.order)
const openFirst = (tasks: Task[]) => [...tasks.filter((task) => !isDone(task)), ...tasks.filter(isDone)]

function partsOf(s: S): Part[] {
  const tasks = visible(s), away = (task: Task) => daysAway(task.due, s.today)
  const filled = (parts: Part[]) => parts.filter((part) => part.items.length)
  switch (groupOf(s)) {
    case 'goal': {
      const goals = s.shown.goals.filter((goal) => !isList(s) || goal.list === s.place), loose = tasks.filter((task) => !task.goal)
      return [
        ...goals.map((goal) => ({ key: goal.id, goal, drop: `goal:${goal.id}`, items: tasks.filter((task) => task.goal === goal.id) })),
        ...filled([{ key: 'loose', name: goals.length ? 'No goal' : undefined, drop: 'goal:', items: loose }]),
      ]
    }
    case 'status': return filled((isList(s) ? listOf(s, s.place).cols : COLUMNS).map((col) => ({ key: col.id, name: col.name, drop: `status:${col.id}`, items: tasks.filter((task) => (isList(s) ? task.status : stageOf(task)) === col.id) })))
    case 'list': return filled(s.shown.lists.map((list) => ({ key: list.id, name: list.name, drop: `list:${list.id}`, items: openFirst(tasks.filter((task) => task.list === list.id)) })))
    case 'pri': return filled(([2, 1, 0] as const).map((pri) => ({ key: `${pri}`, name: pri ? PRIORITIES[pri] : 'Everything else', drop: `pri:${pri}`, items: tasks.filter((task) => task.pri === pri) })))
    case 'due': {
      const dated = tasks.filter((task) => task.due).sort(byDue)
      const some = (name: string, test: (count: number) => boolean) => ({ key: name, name, items: dated.filter((task) => test(away(task))) })
      return filled([some('Late', (n) => n < 0), some('Today', (n) => n === 0), some('Next seven days', (n) => n > 0 && n < 8), some('Later', (n) => n > 7), { key: 'none', name: 'No date', drop: 'due:', items: tasks.filter((task) => !task.due) }])
    }
    // Dropping between finished and open ones would have no effect to see, so each has its own place.
    default: return [{ key: 'open', drop: 'none:', items: tasks.filter((task) => !isDone(task)) }, ...filled([{ key: 'done', items: tasks.filter(isDone) }])]
  }
}

function GoalHead({ goal }: { goal: Goal }) {
  const shut = useStep((s) => !!s.shut[goal.id]), list = useStep((s) => listOf(s, goal.list)), tasks = useStep((s) => s.shown.tasks).filter((task) => task.goal === goal.id)
  return (
    <header>
      <button type="button" className="tool fold" aria-expanded={!shut} aria-label={`${goal.name}: ${shut ? 'show' : 'hide'} its tasks`} onClick={() => fold(goal.id)}><ChevronDown /></button>
      <span className="mark" data-fill={goal.id}><Tile colour={list.colour} fill={partDone(tasks)} /></span>
      <input className="goalname" id={`goal-${goal.id}`} value={goal.name} size={Math.max(goal.name.length, 4)} aria-label="Goal" onChange={(e) => typeGoal(goal.id, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={(e) => e.target.value.trim() || typeGoal(goal.id, 'Goal')} />
      <span className="count">{tasks.filter(isDone).length} of {tasks.length}</span>
      <span className="push" />
      <button type="button" className="tool quiet" aria-label={`More for ${goal.name}`} onClick={(e) => openMenu('goalMenu', goal.id, e.currentTarget)}><Ellipsis /></button>
      <button type="button" className="tool quiet" aria-label={`Add a task to ${goal.name}`} onClick={() => addWith({ goal: goal.id })}><Plus /></button>
    </header>
  )
}

function List() {
  const s = useStep()
  const parts = partsOf(s)
  if (!parts.some((part) => part.goal || part.items.length)) return <Empty />
  return (
    <div className="page">
      {parts.map(({ key, name, goal, drop, items }) => (
        <section key={key} className="group" data-goal={!!goal} data-shut={!!goal && !!s.shut[goal.id]} data-plain={!name && !goal}>
          {goal ? <GoalHead goal={goal} /> : name && <header><h2>{name}</h2><span className="count">{items.length}</span></header>}
          <ul data-drop={drop}>{!(goal && s.shut[goal.id]) && items.map((task) => <Row key={task.id} task={task} />)}</ul>
        </section>
      ))}
    </div>
  )
}

export function Today() {
  const s = useStep()
  const tasks = s.shown.tasks
  const late = tasks.filter((task) => task.due && task.due < s.today && !isDone(task)).sort(byDue)
  const now = openFirst(tasks.filter((task) => (isDone(task) ? task.finished === s.today || (task.due === s.today && !task.finished) : task.due === s.today)))
  const next = tasks.filter((task) => !isDone(task) && task.due > s.today && task.due <= addDays(s.today, 7)).sort(byDue)
  const group = (name: string, items: Task[], drop?: string) => <section className="group"><header><h2>{name}</h2><span className="count">{items.length || ''}</span></header><ul data-drop={drop}>{items.map((task) => <Row key={task.id} task={task} />)}</ul></section>
  return (
    <div className="page">
      {!!late.length && group('Late', late)}
      {group('Today', now, `due:${s.today}`)}
      {!now.length && <p className="nothing">Nothing for today.</p>}
      {!!next.length && group('Next seven days', next)}
    </div>
  )
}

/* Board */
function Board() {
  const s = useStep()
  const own = isList(s), tasks = visible(s), hideDone = lookOf(s).hideDone
  const cols = (own ? listOf(s, s.place).cols : COLUMNS).filter((col) => !(hideDone && col.id === 'done'))
  return (
    <div className="board">
      {cols.map((col) => {
        const items = tasks.filter((task) => (own ? task.status : stageOf(task)) === col.id)
        return (
          <section key={col.id} className="col">
            <header>
              <input id={`column-${col.id}`} value={col.name} size={Math.max(col.name.length, 4)} readOnly={!own} aria-label="Column" onChange={(e) => typeColumn(s.place, col.id, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={(e) => own && !e.target.value.trim() && typeColumn(s.place, col.id, 'Column')} />
              <span className="count">{items.length}</span>
              <span className="push" />
              {own && col.id !== 'todo' && col.id !== 'done' && <button type="button" className="tool quiet" aria-label={`More for ${col.name}`} onClick={(e) => openMenu('columnMenu', col.id, e.currentTarget)}><Ellipsis /></button>}
              <button type="button" className="tool quiet" aria-label={`Add a task to ${col.name}`} onClick={() => addWith({ status: col.id })}><Plus /></button>
            </header>
            <ul className="cards" data-drop={`status:${col.id}`}>{items.map((task) => <Card key={task.id} task={task} />)}</ul>
          </section>
        )
      })}
      {own && <button type="button" className="tool quiet newcol" onClick={() => newColumn(s.place)}><Plus />Column</button>}
    </div>
  )
}

/* Table. A column shows up once something in the list uses it. */
export const Pick = ({ kind, task, children }: { kind: MenuKind; task: Task; children?: React.ReactNode }) =>
  <button type="button" className={`pick${children ? '' : ' none'}`} aria-haspopup="dialog" onClick={(e) => openMenu(kind, task.id, e.currentTarget)}>{children || 'None'}</button>

function Table() {
  const s = useStep()
  const { sort = '', back } = lookOf(s), own = isList(s)
  let tasks = visible(s)
  if (!tasks.length) return <Empty />
  const goals = s.shown.goals.map((goal) => goal.id), lists = s.shown.lists.map((list) => list.id)
  const order = (task: Task) => listOf(s, task.list).cols.findIndex((col) => col.id === task.status) / listOf(s, task.list).cols.length
  type Column = { id: string; name: string; on: boolean; by: (task: Task) => string | number; cell?: (task: Task) => React.ReactNode }
  const every: Column[] = [
    { id: 'title', name: 'Task', on: true, by: (t) => t.title.toLocaleLowerCase() },
    { id: 'status', name: 'Status', on: true, by: order, cell: (t) => <Pick kind="status" task={t}>{listOf(s, t.list).cols.find((col) => col.id === t.status)?.name}</Pick> },
    { id: 'due', name: 'Date', on: tasks.some((t) => t.due), by: (t) => t.due || '9999', cell: (t) => <Pick kind="due" task={t}>{t.due && <Due task={t} />}</Pick> },
    { id: 'pri', name: 'Priority', on: tasks.some((t) => t.pri), by: (t) => -t.pri, cell: (t) => <Pick kind="pri" task={t}>{t.pri ? PRIORITIES[t.pri] : ''}</Pick> },
    { id: 'goal', name: 'Goal', on: tasks.some((t) => t.goal), by: (t) => (t.goal ? goals.indexOf(t.goal) : goals.length), cell: (t) => <Pick kind="goal" task={t}>{goalOf(s, t.goal)?.name}</Pick> },
    { id: 'steps', name: 'Steps', on: tasks.some((t) => t.steps.length), by: (t) => (t.steps.length ? -stepsDone(t) / t.steps.length : 1), cell: (t) => (t.steps.length ? `${stepsDone(t)} of ${t.steps.length}` : '') },
    { id: 'tags', name: 'Tags', on: tasks.some((t) => t.tags.length), by: (t) => t.tags.join(' ') || '\uffff', cell: (t) => <Pick kind="tags" task={t}>{t.tags.map((tag) => `#${tag}`).join(' ')}</Pick> },
    { id: 'list', name: 'List', on: !own, by: (t) => lists.indexOf(t.list), cell: (t) => <Pick kind="list" task={t}>{listOf(s, t.list).name}</Pick> },
  ]
  const columns = every.filter((column) => column.on)
  const by = columns.find((column) => column.id === sort)?.by
  if (by) tasks = [...tasks].sort((a, b) => { const x = by(a), y = by(b); return (x < y ? -1 : x > y ? 1 : 0) * (back ? -1 : 1) || a.order - b.order })
  // Once up, once down, and then back to your own order.
  const press = (id: string) => look(sort !== id ? { sort: id, back: false } : back ? { sort: '', back: false } : { back: true })
  return (
    <div className="sheetwrap">
      <table>
        <thead><tr>{columns.map(({ id, name }) => <th key={id} aria-sort={sort === id ? (back ? 'descending' : 'ascending') : 'none'}><button type="button" data-on={sort === id} onClick={() => press(id)}>{name}{sort === id && (back ? <ArrowDown /> : <ArrowUp />)}</button></th>)}</tr></thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id} data-t={task.id} className={doneClass(task)}>
              {columns.map(({ id, cell }) => <td key={id}>{cell ? cell(task) : <div className="cell"><Tick task={task} /><Open task={task} /></div>}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* Calendar */
/** The first day of the week where this person lives: 0 is Sunday. */
const FIRST_DAY = (() => {
  try {
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } }
    return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7
  } catch { return 1 }
})()

function Calendar() {
  const s = useStep(), small = useNarrow()
  const now = toDate(s.today), first = new Date(now.getFullYear(), now.getMonth() + s.month, 1), start = toKey(first)
  const lead = (first.getDay() - FIRST_DAY + 7) % 7, length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const tasks = visible(s).filter((task) => task.due)
  const press = (key: string) => (small ? useStep.setState({ day: key, context: { due: key } }) : (useStep.setState({ day: key }), addWith({ due: key })))
  const turn = (by: number) => useStep.setState((was) => ({ month: by ? was.month + by : 0 }))
  const picked = tasks.filter((task) => task.due === s.day)
  return (
    <>
      <div className="month">
        <h2>{capital(MONTHS[first.getMonth()])} {first.getFullYear()}</h2>
        <button type="button" className="tool" aria-label="Month before" onClick={() => turn(-1)}><ChevronLeft /></button>
        <button type="button" className="tool" aria-label="Month after" onClick={() => turn(1)}><ChevronRight /></button>
        {s.month !== 0 && <button type="button" className="tool" onClick={() => turn(0)}>This month</button>}
      </div>
      <div className="cal">
        {DAYS.map((_, i) => <b key={i}>{capital(DAYS[(i + FIRST_DAY) % 7]).slice(0, 3)}</b>)}
        {Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, i) => {
          const key = addDays(start, i - lead), some = tasks.filter((task) => task.due === key)
          return (
            <div key={key} className="day" data-drop={`due:${key}`} data-now={key === s.today} data-on={key === s.day} data-out={key.slice(0, 7) !== start.slice(0, 7)}>
              <button type="button" className="num" aria-label={`${sayDay(key, s.today)}, ${some.length} ${some.length === 1 ? 'task' : 'tasks'}. ${small ? 'Show' : 'Add a task'}`} onClick={() => press(key)}>{toDate(key).getDate()}</button>
              {!small && some.map((task) => (
                <div key={task.id} className={`chip${doneClass(task)}`} data-t={task.id} data-dragging={s.dragging === task.id}>
                  <Tile colour={listOf(s, task.list).colour} fill={fillOf(task)} />
                  <button type="button" className="open" onClick={() => openTask(task.id)}><b>{task.title || 'Untitled'}</b></button>
                </div>
              ))}
              {small && <span className="dots">{some.slice(0, 4).map((task) => <i key={task.id} style={{ background: HEX[listOf(s, task.list).colour] }} />)}</span>}
            </div>
          )
        })}
      </div>
      {small && <section className="group picked"><header><h2>{sayDay(s.day, s.today)}</h2></header><ul>{picked.map((task) => <Row key={task.id} task={task} />)}</ul>{!picked.length && <p className="nothing">Nothing on this day.</p>}</section>}
    </>
  )
}

export function View() {
  const view = useStep((s) => lookOf(s).view)
  return view === 'board' ? <Board /> : view === 'table' ? <Table /> : view === 'calendar' ? <Calendar /> : <List />
}
