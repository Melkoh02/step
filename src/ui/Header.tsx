import '../app-menu/app-menu.js'
import { Calendar, Columns3, List, Menu, PanelLeft, Plus, Search, SlidersHorizontal, Table } from 'lucide-react'
import { look, newNote, openMenu, typeList } from '../actions'
import { useNarrow } from '../narrow'
import { hasViews, isList, listOf, lookOf, useStep } from '../store'
import { VIEWS } from './keys'

const ICONS = { list: List, board: Columns3, table: Table, calendar: Calendar }
const NAMES: Record<string, string> = { today: 'Today', all: 'All tasks', notes: 'Notes' }

export function Header() {
  const s = useStep(), small = useNarrow(), own = isList(s), name = own ? listOf(s, s.place).name : NAMES[s.place], { view } = lookOf(s)
  return (
    <header className="header">
      {(small || !s.side) && <app-menu current="step" />}
      {(!small || s.place === 'notes') && <button type="button" className="tool" aria-label="Lists" title="Lists" aria-expanded={s.side} onClick={() => useStep.setState({ side: !s.side })}>{small ? <Menu /> : <PanelLeft />}</button>}
      <input className="title" id="list-title" value={name} size={Math.max(name.length, 4)} readOnly={!own} aria-label={own ? 'List name' : 'Showing'} onChange={(e) => typeList(s.place, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={(e) => own && !e.target.value.trim() && typeList(s.place, 'List')} />
      <span className="push" />
      {hasViews(s) && (
        <>
          <div className="seg views" role="group" aria-label="View">
            {VIEWS.map(([id, label]) => { const Icon = ICONS[id]; return <button key={id} type="button" aria-pressed={view === id} aria-label={label} title={label} onClick={() => look({ view: id })}><Icon />{view === id && <span>{label}</span>}</button> })}
          </div>
          <button type="button" className="tool" aria-label="Arrange" title="Arrange" aria-haspopup="dialog" onClick={(e) => openMenu('arrange', s.place, e.currentTarget)}><SlidersHorizontal /></button>
        </>
      )}
      {!small && <button type="button" className="tool" aria-label="Search" title="Search (/)" onClick={() => useStep.setState({ finding: true })}><Search /></button>}
      {s.place === 'notes' && <button type="button" className="primary" onClick={newNote}><Plus />New note</button>}
    </header>
  )
}
