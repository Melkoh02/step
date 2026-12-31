import { isDone } from '../data'
import { isList, lookOf, type Remembered, type Screen } from '../store'
import type { SyncStatus } from '../sync/engine'
import type { Group, Task } from '../types'

export const PRIORITIES = ['Normal', 'Important', 'Urgent']
export const SAYS: Record<SyncStatus, string> = { syncing: 'Syncing', synced: 'Synced', waiting: 'Waiting for a connection', attention: 'Some changes can’t sync', updateNeeded: 'Reload to update Step' }
export const doneClass = (task: Task) => (isDone(task) ? ' is-done' : '')
/** How a list is grouped: as chosen, or by goal once it has goals. */
export const groupOf = (s: Remembered & Screen): Group => lookOf(s).group ?? (!isList(s) ? 'list' : s.shown.goals.some((goal) => goal.list === s.place) ? 'goal' : 'none')
