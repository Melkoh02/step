import { CloudAlert, CloudCheck, CloudOff, Download, HardDrive, Layers, Plus, RefreshCw, Save, Search, StickyNote, Sun } from 'lucide-react'
import { go, newList, openMenu } from '../actions'
import { isDone, partDone } from '../data'
import { sayWithin } from '../days'
import { install, useInstall } from '../install'
import { useNarrow } from '../narrow'
import { useStep } from '../store'
import { useAccount } from '../sync/account'
import { canSignIn } from '../sync/config'
import type { Task } from '../types'
import { Tile } from './pieces'
import { SAYS } from './words'

export const Logo = () => <svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="20" width="8" height="8" rx="2" fill="#79cf9f" /><rect x="12" y="12" width="8" height="16" rx="2" fill="#74b8ee" /><rect x="21" y="4" width="8" height="24" rx="2" fill="#f0c64a" /></svg>
const ICONS = { syncing: RefreshCw, synced: CloudCheck, waiting: CloudOff, attention: CloudAlert, updateNeeded: CloudAlert }

function Foot() {
  const { state, sync } = useAccount(), { prompt } = useInstall(), backedUp = useStep((s) => s.backedUp), now = useStep((s) => s.today)
  const Icon = state === 'in' ? ICONS[sync] : HardDrive
  const text = state === 'in' ? SAYS[sync] : state === 'unverified' ? 'Confirm your email' : state === 'stranger' ? 'Choose what to keep' : state === 'loading' ? 'Signing in' : canSignIn ? 'Sign in to sync' : 'Kept on this device'
  return (
    <p>
      {prompt && <button type="button" onClick={install}><Download /><em>Install Step</em></button>}
      <button type="button" aria-haspopup="dialog" onClick={(e) => openMenu('backup', '', e.currentTarget)}><Save /><em>{backedUp ? `Backup: ${sayWithin(backedUp, now)}` : 'Backup'}</em></button>
      {canSignIn ? <button type="button" aria-haspopup="dialog" onClick={() => useStep.setState({ account: true })}><Icon /><em>{text}</em></button> : <span><Icon /><em>{text}</em></span>}
    </p>
  )
}

export function Side({ closing }: { closing: boolean }) {
  const s = useStep(), small = useNarrow(), { tasks, lists, notes } = s.shown
  const open = (test: (task: Task) => boolean) => tasks.filter((task) => !isDone(task) && test(task)).length || ''
  const item = (id: string, mark: React.ReactNode, name: string, count: number | string) => <li key={id}><button type="button" aria-current={s.place === id} onClick={() => go(id)}>{mark}<span>{name || 'Untitled'}</span><small>{count}</small></button></li>
  return (
    <nav className="side sheet" aria-label="Lists" data-closing={closing}>
      <div className="brand">{small ? <Logo /> : <app-menu current="step" />}Step</div>
      <ul>
        {small && <li><button type="button" onClick={() => useStep.setState({ finding: true, side: false })}><Search /><span>Search</span></button></li>}
        {item('today', <Sun />, 'Today', open((task) => !!task.due && task.due <= s.today))}
        {item('all', <Layers />, 'All tasks', open(() => true))}
        {item('notes', <StickyNote />, 'Notes', notes.length || '')}
      </ul>
      <ul>
        {lists.map((list) => item(list.id, <span className="mark" data-fill={list.id}><Tile colour={list.colour} fill={partDone(tasks.filter((task) => task.list === list.id))} plain /></span>, list.name, open((task) => task.list === list.id)))}
        <li><button type="button" onClick={newList}><Plus /><span>New list</span></button></li>
      </ul>
      <Foot />
    </nav>
  )
}
