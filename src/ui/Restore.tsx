import { restore } from '../backup'
import { sayWithin } from '../days'
import { useStep } from '../store'
import { Dialog } from './Dialog'

const close = () => useStep.setState({ incoming: null })
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

export function Restore() {
  const incoming = useStep((s) => s.incoming), now = useStep((s) => s.today)
  if (!incoming) return null
  const { data, saved } = incoming
  return (
    <Dialog name="box" label="Open a backup" close={close}>
      <div>
        <header><h2>Open a backup</h2></header>
        <p>{some(data.tasks.length, 'task')} in {some(data.lists.length, 'list')}, and {some(data.notes.length, 'note')}{saved && `, saved ${sayWithin(saved, now)}`}.</p>
        <button type="button" className="primary" onClick={() => restore('add')}>Add what’s missing here</button>
        <button type="button" className="second" onClick={() => restore('replace')}>Replace what’s here</button>
        <div className="links"><button type="button" onClick={close}>Cancel</button></div>
      </div>
    </Dialog>
  )
}
