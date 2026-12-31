import { X } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useStep } from '../store'
import { confirmVerified, deleteAccount, explain, load, signOut, stepBack, syncNow, takeOver, unsent, useAccount } from '../sync/account'
import { Dialog } from './Dialog'
import { SAYS } from './words'

type Page = 'in' | 'up' | 'reset' | 'password' | 'email' | 'delete' | 'leave' | ''
const close = () => useStep.setState({ account: false })

const Field = ({ label, name, type = 'password', complete, min }: { label: string; name: string; type?: string; complete: string; min?: number }) =>
  <label>{label}<input name={name} type={type} autoComplete={complete} required minLength={min} /></label>

/** Signing in, and everything about the account. */
export function Account() {
  const { state, email, hasPassword, sync } = useAccount()
  const [page, setPage] = useState<Page>(''), [busy, setBusy] = useState(false), [wrong, setWrong] = useState(''), [told, setTold] = useState(''), [count, setCount] = useState(0)
  // Fetched now, because a browser only allows Google's window right after a press.
  useEffect(() => { load().catch((error) => setWrong(explain(error))) }, [])
  const show = (next: Page) => { setPage(next); setWrong(''); setTold('') }
  const run = async (work: () => Promise<unknown>, done = '') => {
    setBusy(true); setWrong(''); setTold('')
    try { await work(); if (done) setTold(done) } catch (error) { setWrong(explain(error)) } finally { setBusy(false) }
  }
  const form = (work: (get: (name: string) => string) => Promise<unknown>, button: string, fields: ReactNode, done = '', next?: Page) => (
    <form key={page} onSubmit={(e: FormEvent<HTMLFormElement>) => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      void run(async () => { await work((name) => String(data.get(name) ?? '')); if (next !== undefined) setPage(next) }, done)
    }}>{fields}{wrong && <p className="wrong" role="alert">{wrong}</p>}<button className="primary" disabled={busy}>{button}</button></form>
  )
  const google = <button type="button" className="second" disabled={busy} onClick={() => run(async () => (await load()).signInWithGoogle())}>Continue with Google</button>
  const link = (to: Page, text: string) => <button type="button" onClick={() => show(to)}>{text}</button>

  let title = 'Sign in', body: ReactNode
  if (state === 'loading') body = <p>One moment.</p>
  else if (state === 'none') {
    if (page === 'reset') {
      title = 'New password'
      body = <>{form(async (get) => (await load()).sendReset(get('email')), 'Send the link', <Field label="Email" name="email" type="email" complete="username" />, 'If that address has an account, a link is on its way.')}<div className="links">{link('', 'Back')}</div></>
    } else {
      const up = page === 'up'
      title = up ? 'Create an account' : 'Sign in'
      body = (
        <>
          <p>See your tasks on every device. What is on this one is added to your account.</p>
          {google}
          <span className="or">or</span>
          {form(async (get) => { const loaded = await load(); await (up ? loaded.signUp : loaded.signInWithEmail)(get('email'), get('password')) }, up ? 'Create account' : 'Sign in',
            <><Field label="Email" name="email" type="email" complete="username" /><Field label={up ? 'Password, at least 8 characters' : 'Password'} name="password" complete={up ? 'new-password' : 'current-password'} min={up ? 8 : undefined} /></>)}
          <div className="links">{up ? link('', 'I have an account') : <>{link('up', 'Create an account')}{link('reset', 'Forgot password')}</>}</div>
        </>
      )
    }
  } else if (state === 'unverified') {
    title = 'Confirm your email'
    body = (
      <>
        <p>Open the link we sent to {email}. Syncing starts after that. Until then everything stays on this device.</p>
        <button type="button" className="primary" disabled={busy} onClick={() => run(async () => { if (!(await confirmVerified())) setTold('Not confirmed yet. The email may be in your spam folder.') })}>I opened it</button>
        <div className="links"><button type="button" disabled={busy} onClick={() => run(async () => (await load()).sendVerification(), 'Sent again.')}>Send it again</button><button type="button" disabled={busy} onClick={() => run(stepBack)}>Use another account</button></div>
      </>
    )
  } else if (state === 'stranger') {
    title = 'Someone else’s changes'
    body = (
      <>
        <p>This device has changes from another account that were never synced. Signing in as {email} removes them.</p>
        <button type="button" className="primary" disabled={busy} onClick={() => run(stepBack)}>Keep them and sign out</button>
        <button type="button" className="second" disabled={busy} onClick={() => run(takeOver)}>Remove them and go on</button>
      </>
    )
  } else if (page === 'password') {
    title = 'Change password'
    body = <>{form(async (get) => (await load()).changePassword(get('now'), get('next')), 'Change password', <><Field label="Password now" name="now" complete="current-password" /><Field label="New password, at least 8 characters" name="next" complete="new-password" min={8} /></>, 'Your password is changed.', '')}<div className="links">{link('', 'Back')}</div></>
  } else if (page === 'email') {
    title = 'Change email'
    body = <>{form(async (get) => (await load()).changeEmail(get('now'), get('email')), 'Send the link', <><Field label="New email" name="email" type="email" complete="email" /><Field label="Password" name="now" complete="current-password" /></>, 'Open the link we sent to the new address. Then sign in with it.', '')}<div className="links">{link('', 'Back')}</div></>
  } else if (page === 'delete') {
    title = 'Delete account'
    body = <><p>This deletes your account and everything in it for good. Your tasks stay on this device.</p>{form(async (get) => { await (await load()).confirmIdentity(hasPassword ? get('now') : null); await deleteAccount() }, 'Delete my account', hasPassword && <Field label="Password" name="now" complete="current-password" />, '', '')}<div className="links">{link('', 'Keep it')}</div></>
  } else if (page === 'leave') {
    title = 'Sign out'
    body = (
      <>
        <p>{count ? `${count} ${count === 1 ? 'change hasn’t' : 'changes haven’t'} synced yet. Signing out now loses ${count === 1 ? 'it' : 'them'}.` : 'Your tasks leave this device and stay in your account.'}</p>
        {wrong && <p className="wrong" role="alert">{wrong}</p>}
        <button type="button" className="primary" disabled={busy} onClick={() => run(async () => { await signOut(); close() })}>{count ? 'Sign out anyway' : 'Sign out'}</button>
        <div className="links">{link('', 'Stay signed in')}</div>
      </>
    )
  } else {
    title = 'Your account'
    body = (
      <>
        <p>{email}<br />{SAYS[sync]}{sync === 'attention' && '. A task or note may be too long.'}</p>
        {sync === 'updateNeeded' ? <button type="button" className="primary" onClick={() => location.reload()}>Reload</button> : sync !== 'synced' && <button type="button" className="second" disabled={sync === 'syncing'} onClick={syncNow}>Sync now</button>}
        <button type="button" className="second" disabled={busy} onClick={() => run(async () => { setCount(await unsent()); setPage('leave') })}>Sign out</button>
        <div className="links">{hasPassword && <>{link('password', 'Change password')}{link('email', 'Change email')}</>}{link('delete', 'Delete account')}</div>
      </>
    )
  }
  const hasForm = (state === 'none') || (state === 'in' && ['password', 'email', 'delete', 'leave'].includes(page))
  return (
    <Dialog name="box" label={title} close={close}>
      <div>
        <header><h2>{title}</h2><button type="button" className="tool quiet" aria-label="Close" onClick={close}><X /></button></header>
        {body}
        {wrong && !hasForm && <p className="wrong" role="alert">{wrong}</p>}
        {told && <p role="status">{told}</p>}
      </div>
    </Dialog>
  )
}
