import { Menu as MenuIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { today } from './days'
import { saveBackup } from './backup'
import { useNarrow } from './narrow'
import { lookOf, taskOf, undo, useStep } from './store'
import { Account } from './ui/Account'
import { Composer } from './ui/Composer'
import { Detail } from './ui/Detail'
import { offerStatus, onPress, wasGesture } from './ui/drag'
import { Finder } from './ui/Finder'
import { useGlide } from './ui/glide'
import { Header } from './ui/Header'
import { onKey } from './ui/keys'
import { Menu } from './ui/Menu'
import { Notes } from './ui/Notes'
import { Restore } from './ui/Restore'
import { Side } from './ui/Side'
import { usePresence } from './ui/usePresence'
import { Today, View } from './ui/views'

function Notice() {
  const notice = useStep((s) => s.notice)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => useStep.setState({ notice: null }), notice.undo ? 7000 : 4000)
    return () => clearTimeout(timer)
  }, [notice])
  return <div role="status">{notice && <div className="notice" key={notice.key}><span>{notice.text}</span>{notice.undo && <button type="button" onClick={() => undo(notice.undo)}>Undo</button>}</div>}</div>
}

export function App() {
  const s = useStep(), small = useNarrow()
  const side = usePresence(s.side, small ? 200 : 0), detail = usePresence(!!s.task, small ? 200 : 0)
  // Still shown while its sheet slides away.
  const [last, setLast] = useState('')
  if (s.task && s.task !== last) setLast(s.task)
  const task = taskOf(s, s.task || last)
  useGlide()

  useEffect(() => {
    const day = () => { if (useStep.getState().today !== today()) useStep.setState({ today: today() }) }
    const timer = setInterval(day, 30_000)
    // On an iPhone the keyboard covers the page instead of making it smaller.
    const view = window.visualViewport
    const size = () => { if (view && Math.abs(view.scale - 1) < 0.01) { document.documentElement.style.setProperty('--h', `${view.height}px`); if (view.offsetTop) scrollTo(0, 0) } }
    document.addEventListener('visibilitychange', day)
    addEventListener('keydown', onKey)
    view?.addEventListener('resize', size)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', day); removeEventListener('keydown', onKey); view?.removeEventListener('resize', size) }
  }, [])

  // Nothing yet, rather than an empty list that fills a moment later.
  if (!s.ready) return null
  const notes = s.place === 'notes'
  return (
    <div onPointerDown={onPress} onClickCapture={(e) => { if (wasGesture()) { e.preventDefault(); e.stopPropagation() } }}
      onContextMenu={(e) => { const target = e.target as Element; if (offerStatus(target) || (small && target.closest('#main [data-t]'))) e.preventDefault() }}>
      <div className="app" data-side={s.side ? 'open' : 'shut'} data-detail={!!s.task} data-wide={lookOf(s).view !== 'list'}>
        {side.mounted && <Side closing={side.closing && small} />}
        <section className="middle">
          <div>
            <Header />
            {s.trouble && <div className="trouble" role="alert"><span>{s.trouble}</span><button type="button" className="tool" onClick={saveBackup}>Save a backup</button></div>}
          </div>
          <div className="well">
            {!notes && <div className="add">{small && <button type="button" className="tool" id="lists" aria-label="Lists" aria-expanded={s.side} onClick={() => useStep.setState({ side: true })}><MenuIcon /></button>}<Composer /></div>}
            <main className="main" id="main" data-notes={notes}>{notes ? <Notes /> : s.place === 'today' ? <Today /> : <View />}</main>
          </div>
        </section>
        <div className="scrim" onClick={() => useStep.setState(small ? { task: '', side: false } : { task: '' })} />
        {detail.mounted && task && <Detail key={task.id} task={task} closing={detail.closing && small} />}
      </div>
      {s.menu && <Menu menu={s.menu} />}
      {s.finding && <Finder />}
      {s.account && <Account />}
      <Restore />
      <Notice />
    </div>
  )
}
