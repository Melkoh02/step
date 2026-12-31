import { Search, StickyNote } from 'lucide-react'
import { useState } from 'react'
import { go } from '../actions'
import { fillOf, isDone } from '../data'
import { listOf, taskOf, useStep } from '../store'
import type { Note } from '../types'
import { Dialog } from './Dialog'
import { Tile } from './pieces'

const MOST = 30

export function Finder() {
  const s = useStep(), [text, setText] = useState('')
  const words = text.toLowerCase().split(/\s+/).filter(Boolean), hit = (parts: string[]) => { const all = parts.join(' ').toLowerCase(); return words.every((word) => all.includes(word)) }
  const close = () => useStep.setState({ finding: false })
  const tasks = s.shown.tasks.filter((task) => (words.length ? hit([task.title, task.note, ...task.tags.map((tag) => `#${tag}`), ...task.steps.map((step) => step.text)]) : !isDone(task))).sort((a, b) => +isDone(a) - +isDone(b))
  const notes = words.length ? s.shown.notes.filter((note) => hit([note.title, ...note.blocks.map((block) => block.text ?? taskOf(s, block.task!)?.title ?? '')])) : []
  const titled = notes.filter((note) => hit([note.title]))
  const noteRow = (note: Note) => <li key={note.id}><button type="button" onClick={() => { close(); go('notes'); useStep.setState({ note: note.id, reading: true }) }}><StickyNote /><span>{note.title || 'Untitled'}</span><small>Note</small></button></li>
  return (
    <Dialog name="finder" label="Search" close={close}>
      <label><Search /><input autoFocus aria-label="Search tasks and notes" placeholder="Search tasks and notes" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
        const first = e.currentTarget.closest('dialog')!.querySelector<HTMLElement>('li button')
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); first?.click() }
        if (e.key === 'ArrowDown') { e.preventDefault(); first?.focus() }
      }} /></label>
      <ul onKeyDown={(e) => {
        const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]
        if (!by) return
        e.preventDefault()
        const all = [...e.currentTarget.querySelectorAll('button')], next = all.indexOf(document.activeElement as HTMLButtonElement) + by
        if (next < 0) e.currentTarget.closest('dialog')!.querySelector('input')!.focus()
        else all[next]?.focus()
      }}>
        {titled.slice(0, MOST).map(noteRow)}
        {tasks.slice(0, MOST).map((task) => <li key={task.id}><button type="button" onClick={() => { close(); go(task.list); useStep.setState({ task: task.id }) }}><Tile colour={listOf(s, task.list).colour} fill={fillOf(task)} /><span>{task.title || 'Untitled'}</span><small>{listOf(s, task.list).name}</small></button></li>)}
        {notes.filter((note) => !titled.includes(note)).slice(0, MOST).map(noteRow)}
        {!notes.length && !tasks.length && <li className="count" style={{ padding: 10 }}>Nothing found.</li>}
      </ul>
    </Dialog>
  )
}
