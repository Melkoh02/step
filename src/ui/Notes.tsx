import { ArrowUpRight, ChevronLeft, ListChecks, Plus, Trash2 } from 'lucide-react'
import { useRef, type KeyboardEvent } from 'react'
import { deleteNote, joined, lineToTask, newNote, nextTask, openMenu, openTask, taskToText, typeBlock, typeNote, typeTask, writeOn } from '../actions'
import { listOf, taskOf, useStep, type Remembered, type Screen } from '../store'
import type { Block, Note } from '../types'
import { Grow } from './Grow'
import { Due, Tick, Tile } from './pieces'
import { doneClass } from './words'

const words = (s: Remembered & Screen, note: Note) => note.blocks.map((block) => (block.task !== undefined ? taskOf(s, block.task)?.title : block.text)).join(' ').trim() || 'Empty'

/** Up and down go from one part of a note to the next. */
function walk(event: KeyboardEvent<HTMLTextAreaElement>) {
  const { key, currentTarget: field } = event, { value, selectionStart: at, selectionEnd: end } = field
  if (event.shiftKey || at !== end) return
  const up = key === 'ArrowUp' && !value.slice(0, at).includes('\n') && (at === 0 || field.clientHeight < 40)
  const down = key === 'ArrowDown' && !value.slice(at).includes('\n') && (at === value.length || field.clientHeight < 40)
  if (!up && !down) return
  const all = [...document.querySelectorAll<HTMLTextAreaElement>('.paper textarea')], next = all[all.indexOf(field) + (up ? -1 : 1)]
  if (!next) return
  event.preventDefault()
  next.focus()
  const spot = up ? next.value.length : 0
  next.setSelectionRange(spot, spot)
}

function Text({ note, block, only }: { note: Note; block: Block & { text: string }; only: boolean }) {
  return (
    <div className="line">
      <Grow id={`block-${block.id}`} data-block={block.id} aria-label="Text" placeholder={only ? 'Write something' : ''} value={block.text} onChange={(e) => typeBlock(note.id, block.id, e.target.value)} onKeyDown={walk} />
    </div>
  )
}

function TaskLine({ note, block }: { note: Note; block: Block & { task: string } }) {
  const task = useStep((s) => taskOf(s, block.task))
  if (!task) return null
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { value, selectionStart: at, selectionEnd: end } = event.currentTarget
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') { event.preventDefault(); nextTask(note.id, block.id, value.slice(0, at).trim(), value.slice(end).trim()) }
    else if (event.key === 'Backspace' && at === 0 && end === 0) { event.preventDefault(); taskToText(note.id, block.id) }
    else walk(event)
  }
  return (
    <div className={`line${doneClass(task)}`} data-fill={task.id}>
      <Tick task={task} />
      <Grow id={`block-${block.id}`} aria-label="Task" value={task.title} placeholder="Task" onChange={(e) => typeTask(task.id, { title: e.target.value.replace(/\n+/g, ' ') })} onKeyDown={onKeyDown} />
      <Due task={task} />
      <button type="button" className="tool quiet turn" aria-label="Open this task" title="Open this task" onClick={() => openTask(task.id)}><ArrowUpRight /></button>
    </div>
  )
}

function Paper({ note }: { note: Note }) {
  const list = useStep((s) => listOf(s, note.list)), many = useStep((s) => s.shown.lists.length > 1)
  // Where the cursor was last, for the button that makes that line a task.
  const last = useRef<{ block: string; at: number } | null>(null)
  const makeTask = () => {
    const blocks = joined(note.blocks), spot = last.current && blocks.find((block) => block.id === last.current?.block && block.text !== undefined)
    const block = spot ?? blocks.findLast((some) => some.text !== undefined)
    if (block?.text === undefined) return writeOn(note.id)
    const at = spot ? block.text.slice(0, last.current!.at).split('\n').length - 1 : block.text.split('\n').length - 1
    lineToTask(note.id, block.id, at)
  }
  return (
    <article className="paper" onClick={(e) => { if (e.target === e.currentTarget || (e.target as Element).matches('.paper > div')) writeOn(note.id) }}
      onSelect={(e) => { const field = e.target as HTMLTextAreaElement; if (field.dataset.block) last.current = { block: field.dataset.block, at: field.selectionStart } }}>
      <div>
        <div className="bar">
          <button type="button" className="tool quiet back" onClick={() => useStep.setState({ reading: false })}><ChevronLeft />Notes</button>
          {many && <button type="button" className="tool" aria-haspopup="dialog" onClick={(e) => openMenu('noteList', note.id, e.currentTarget)}><Tile colour={list.colour} fill={1} plain />{list.name}</button>}
          <span className="push" />
          <button type="button" className="tool" title="Make this line a task" onPointerDown={(e) => e.preventDefault()} onClick={makeTask}><ListChecks />Make a task</button>
          <button type="button" className="tool quiet" aria-label="Delete note" title="Delete note" onClick={() => deleteNote(note.id)}><Trash2 /></button>
        </div>
        <input className="big" id="note-title" value={note.title} placeholder="Title" aria-label="Title" onChange={(e) => typeNote(note.id, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); document.querySelector<HTMLElement>('.paper textarea')?.focus() } }} />
        {note.blocks.map((block) => (block.task !== undefined ? <TaskLine key={block.id} note={note} block={block} /> : <Text key={block.id} note={note} block={block} only={note.blocks.length === 1} />))}
        {!note.blocks.length && <button type="button" className="tool quiet" onClick={() => writeOn(note.id)}>Write something</button>}
        <p className="tip">Start a line with [] to make it a task. It shows up in {list.name} too.</p>
      </div>
    </article>
  )
}

export function Notes() {
  const s = useStep()
  const { notes } = s.shown, open = notes.find((note) => note.id === s.note) ?? notes[0]
  if (!open) return <div className="empty"><strong>No notes yet</strong><span>Write anything. A line can become a task when it needs doing.</span><button type="button" className="primary" onClick={newNote}><Plus />New note</button></div>
  return (
    <div className="notes" data-reading={s.reading}>
      <nav className="notelist" aria-label="Notes">
        {notes.map((note) => (
          <button key={note.id} type="button" aria-current={note === open} onClick={() => useStep.setState({ note: note.id, reading: true })}>
            <Tile colour={listOf(s, note.list).colour} fill={1} plain /><b>{note.title || 'Untitled'}</b><span className="words">{words(s, note)}</span>
          </button>
        ))}
      </nav>
      <Paper key={open.id} note={open} />
    </div>
  )
}
