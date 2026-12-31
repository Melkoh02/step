import { ArrowUpRight, CalendarDays, CircleAlert, Flag, Plus, Tag, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { addSteps, deleteStep, deleteTask, openMenu, stepToTask, taskToGoal, toggleStep, typeStep, typeTask } from '../actions'
import { stepsDone } from '../data'
import { readLines } from '../read'
import { goalOf, listOf, useStep, type MenuKind } from '../store'
import type { Task } from '../types'
import { pullToClose } from './drag'
import { Grow } from './Grow'
import { Due, Tick, Tile } from './pieces'
import { Pick } from './views'
import { PRIORITIES } from './words'

const ICONS = { due: CalendarDays, pri: CircleAlert, goal: Flag, tags: Tag }

/** One task. It shows only the details it has; the rest wait in one quiet row. */
export function Detail({ task, closing }: { task: Task; closing: boolean }) {
  const list = useStep((s) => listOf(s, task.list)), goal = useStep((s) => goalOf(s, task.goal)), many = useStep((s) => s.shown.lists.length > 1)
  const [step, setStep] = useState('')
  const close = () => useStep.setState({ task: '' })
  const props: [MenuKind, string, boolean, React.ReactNode][] = [
    ['status', 'Status', true, list.cols.find((col) => col.id === task.status)?.name],
    ['due', 'Date', !!task.due, <Due key="due" task={task} />],
    ['pri', 'Priority', !!task.pri, PRIORITIES[task.pri]],
    ['goal', 'Goal', !!goal, goal?.name],
    ['tags', 'Tags', !!task.tags.length, task.tags.map((tag) => `#${tag}`).join(' ')],
    ['list', 'List', many, list.name],
  ]
  const add = () => { if (step.trim()) { addSteps(task.id, [step.trim()]); setStep('') } }
  return (
    <aside className="detail sheet" aria-label="Task" data-closing={closing}>
      <header onPointerDown={(e) => pullToClose(e, close)}>
        <span className="push" />
        <button type="button" className="tool quiet" aria-label="Delete task" title="Delete task" onClick={() => deleteTask(task.id)}><Trash2 /></button>
        <button type="button" className="tool quiet" aria-label="Close" title="Close" onClick={close}><X /></button>
      </header>
      <div className="big-title" data-fill={`d${task.id}`}>
        <Tick task={task} />
        <Grow id="task-title" aria-label="Task" value={task.title} placeholder="Task" onChange={(e) => typeTask(task.id, { title: e.target.value.replace(/\n+/g, ' ') })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />
      </div>
      <div className="props">{props.filter(([, , on]) => on).map(([kind, name, , value]) => <div key={kind} className="prop"><span>{name}</span><Pick kind={kind} task={task}>{value}</Pick></div>)}</div>
      <div className="more">
        {props.filter(([kind, , on]) => !on && kind in ICONS).map(([kind, name]) => { const Icon = ICONS[kind as keyof typeof ICONS]; return <button key={kind} type="button" aria-haspopup="dialog" onClick={(e) => openMenu(kind, task.id, e.currentTarget)}><Icon />{name}</button> })}
      </div>
      <Grow className="note" id="task-note" aria-label="Note" placeholder="Write a note" value={task.note} onChange={(e) => typeTask(task.id, { note: e.target.value })} />
      <h3>Steps{!!task.steps.length && <span className="count">{stepsDone(task)} of {task.steps.length}</span>}</h3>
      <ul className="steps">
        {task.steps.map((one) => (
          <li key={one.id} className={one.done ? 'is-done' : ''} data-fill={one.id}>
            <button type="button" className="steptick" aria-label={`${one.text}: ${one.done ? 'done. Open again' : 'mark done'}`} onClick={() => toggleStep(task.id, one.id)}><Tile colour={list.colour} fill={one.done ? 1 : 0} /></button>
            <Grow aria-label="Step" value={one.text} onChange={(e) => typeStep(task.id, one.id, e.target.value.replace(/\n+/g, ' '))} onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); document.getElementById('new-step')?.focus() }
              if (e.key === 'Backspace' && !one.text) { e.preventDefault(); deleteStep(task.id, one.id); document.getElementById('new-step')?.focus() }
            }} />
            <button type="button" className="out" aria-label="Make it a task of its own" title="Make it a task of its own" onClick={() => stepToTask(task.id, one.id)}><ArrowUpRight /></button>
            <button type="button" className="out" aria-label="Delete step" title="Delete step" onClick={() => deleteStep(task.id, one.id)}><X /></button>
          </li>
        ))}
        <li className="fresh">
          <Plus />
          <input id="new-step" value={step} placeholder={task.steps.length ? 'Another step' : 'Break it into steps'} aria-label="Add a step" enterKeyHint="done" onChange={(e) => setStep(e.target.value)} onBlur={add}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add() } }}
            onPaste={(e) => { const lines = readLines(e.clipboardData.getData('text')); if (lines.length > 1) { e.preventDefault(); addSteps(task.id, lines) } }} />
        </li>
      </ul>
      {task.steps.length > 1 && !task.goal && <button type="button" className="grow" onClick={() => taskToGoal(task.id)}><Flag /><span><b>Make it a goal</b>Each step becomes a task under it</span></button>}
    </aside>
  )
}
