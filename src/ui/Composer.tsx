import { ArrowUp, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { addTasks, openMenu, pasteTasks } from '../actions'
import { daysAway, sayDay } from '../days'
import { useNarrow } from '../narrow'
import { readTask, type Found } from '../read'
import { goalOf, isList, notify, target, useStep, type Context } from '../store'
import { Tile } from './pieces'
import { PRIORITIES } from './words'

/** Where tasks are typed. What it understood shows as chips, and pressing one makes it plain text again. */
export function Composer() {
  const [text, setText] = useState(''), [ignored, setIgnored] = useState<string[]>([])
  const s = useStep(), small = useNarrow()
  const list = target(s), { title, found } = readTask(text, ignored, s.today)
  const say = (one: Found) => (one.is === 'due' ? sayDay(one.due, s.today) : one.is === 'pri' ? PRIORITIES[one.pri] : `#${one.tag}`)
  const known = ([['goal', goalOf(s, s.context.goal ?? '')?.name], ['status', list.cols.find((col) => col.id === s.context.status)?.name], ['due', s.context.due && !found.some((one) => one.is === 'due') && sayDay(s.context.due, s.today)]] as [keyof Context, string | undefined][]).filter(([, name]) => name)
  const focus = () => document.getElementById('new')?.focus()
  const add = () => {
    const [made] = addTasks([text], ignored)
    if (!made) return
    setText('')
    setIgnored([])
    if (s.place === 'today' && daysAway(made.due || '9999-12-31', s.today) > 7) notify(`Added to ${list.name}`)
    requestAnimationFrame(() => document.querySelector(`#main [data-t="${made.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
  }
  return (
    <form autoComplete="off" onSubmit={(e) => { e.preventDefault(); add(); focus() }}>
      <Plus />
      <input id="new" aria-label="Add a task" placeholder="Add a task" enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} onPaste={(e) => { if (pasteTasks(e.clipboardData.getData('text'))) e.preventDefault() }} />
      <span className="found">
        {!isList(s) && s.shown.lists.length > 1 && !known.some(([key]) => key === 'goal') && <button type="button" aria-haspopup="dialog" aria-label={`Goes to ${list.name}`} onClick={(e) => openMenu('into', '', e.currentTarget)}><Tile colour={list.colour} fill={1} plain />{list.name}</button>}
        {known.map(([key, name]) => <button key={key} type="button" aria-label={`Remove ${name}`} onClick={() => { useStep.setState({ context: { ...s.context, [key]: undefined } }); focus() }}>{name}<X /></button>)}
        {found.map((one) => <button key={one.raw} type="button" aria-label={`Remove ${say(one)}`} onClick={() => { setIgnored([...ignored, one.raw]); focus() }}>{say(one)}<X /></button>)}
      </span>
      <button className="primary" disabled={!title} aria-label="Add" onPointerDown={(e) => e.preventDefault()}>{small ? <ArrowUp /> : 'Add'}</button>
    </form>
  )
}
