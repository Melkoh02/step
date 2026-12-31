import { Check, ListChecks, StickyNote } from 'lucide-react'
import { memo, type CSSProperties } from 'react'
import { openTask, toggleTask } from '../actions'
import { fillOf, HEX, isDone, stageOf, stepsDone } from '../data'
import { daysAway, sayDay } from '../days'
import { goalOf, isList, listOf, useStep } from '../store'
import type { Colour, Task } from '../types'
import { doneClass, PRIORITIES } from './words'

const vars = (colour: Colour, fill: number) => ({ '--c': HEX[colour], '--f': `${fill}` }) as CSSProperties

/** The mark of a task, a goal or a list. It fills up as the work gets done. */
export const Tile = ({ colour, fill, plain }: { colour: Colour; fill: number; plain?: boolean }) =>
  <span className="tile" style={vars(colour, fill)}><span><i /></span>{fill === 1 && !plain && <Check />}</span>

export function Tick({ task }: { task: Task }) {
  const list = useStep((s) => listOf(s, task.list))
  const status = list.cols.find((col) => col.id === task.status)?.name ?? ''
  return (
    <button type="button" className="tile" data-tick={task.id} style={vars(list.colour, fillOf(task))} aria-label={`${task.title}: ${status}. ${isDone(task) ? 'Open again' : 'Mark done'}`} onClick={() => toggleTask(task.id)}>
      <span><i /></span>{isDone(task) && <Check />}
    </button>
  )
}

export function Due({ task }: { task: Task }) {
  const now = useStep((s) => s.today)
  if (!task.due) return null
  const away = daysAway(task.due, now)
  return <span className={`due${isDone(task) ? '' : away < 0 ? ' late' : away === 0 ? ' now' : ''}`}>{sayDay(task.due, now)}</span>
}
export const Bang = ({ task }: { task: Task }) => (task.pri ? <span className="bang" title={PRIORITIES[task.pri]} aria-label={PRIORITIES[task.pri]}>{'!'.repeat(task.pri)}</span> : null)

function Meta({ task, card }: { task: Task; card?: boolean }) {
  const list = useStep((s) => listOf(s, task.list)), goal = useStep((s) => goalOf(s, task.goal)), alone = useStep(isList)
  const bits = [
    card && goal && <span key="goal">{goal.name}</span>,
    !alone && <span key="list">{list.name}</span>,
    !card && stageOf(task) === 'doing' && <span key="status">{list.cols.find((col) => col.id === task.status)?.name}</span>,
    !!task.steps.length && <span key="steps"><ListChecks />{stepsDone(task)} of {task.steps.length}</span>,
    !!task.note.trim() && <span key="note" title="Has a note"><StickyNote aria-label="Has a note" /></span>,
    ...task.tags.map((tag) => <span key={`#${tag}`}>#{tag}</span>),
    card && !!task.pri && <Bang key="pri" task={task} />,
    card && task.due && <Due key="due" task={task} />,
  ].filter(Boolean)
  return bits.length ? <span className="meta">{bits}</span> : null
}

export function Open({ task, meta }: { task: Task; meta?: 'row' | 'card' }) {
  const on = useStep((s) => s.task === task.id)
  return <button type="button" className="open" aria-current={on || undefined} onClick={() => openTask(task.id)}><b>{task.title || 'Untitled'}</b>{meta && <Meta task={task} card={meta === 'card'} />}</button>
}

export const Row = memo(function Row({ task }: { task: Task }) {
  const dragged = useStep((s) => s.dragging === task.id)
  return (
    <li className="swipe" data-t={task.id} data-dragging={dragged}>
      <div className="under" hidden />
      <div className={`row${doneClass(task)}`}><Tick task={task} /><Open task={task} meta="row" /><Bang task={task} /><Due task={task} /></div>
    </li>
  )
})
export const Card = memo(function Card({ task }: { task: Task }) {
  const dragged = useStep((s) => s.dragging === task.id)
  return <li className={`card${doneClass(task)}`} data-t={task.id} data-dragging={dragged}><Tick task={task} /><Open task={task} meta="card" /></li>
})
