/*
 * Keeps this device and the account equal. The same approach as Froggy Money: every change is
 * stored here first, and the later edit wins.
 */
import type { Change } from '../types'
import { applyDocs, correctFuture, getKnown, markSending, markSent, pendingCount, pendingDocs, SCHEMA_VERSION, setKnown, type SyncDoc } from './local'

/** The server refused a write: the record changed there first, or isn't allowed. */
export class RefusedError extends Error {}
class UpdateNeededError extends Error {}

export type Page = { docs: SyncDoc[]; /** Server time of the newest one, ms. */ cursor: number }

/** The person's records on the server. Implemented with Firestore in cloud.ts. */
export interface Cloud {
  /** Everything stored after `cursor`, or all of it. */
  fetchSince(cursor: number | null): Promise<Page>
  /** Store all of them or none. */
  commit(docs: SyncDoc[]): Promise<void>
  /** Report new records as they are stored. Returns how to stop. */
  listen(cursor: number, onPage: (page: Page) => void, onError: () => void): () => void
  /** How far the server's clock is ahead of this device's, in milliseconds. */
  clockOffset(): Promise<number>
}

export type SyncStatus =
  | 'syncing'
  | 'synced'
  /** No connection. Tries again by itself. */
  | 'waiting'
  /** The server keeps refusing something. */
  | 'attention'
  /** Another device runs a newer version whose data this one doesn't understand. */
  | 'updateNeeded'

const BATCH = 200
/** Read a little of what was already read, in case two devices stored at the same moment. */
const OVERLAP = 60_000
const RETRY = [5_000, 15_000, 30_000, 60_000]
const AFTER_CHANGE = 1_500

export class SyncEngine {
  private running: Promise<void> | null = null
  private again = false
  private stopped = false
  private failures = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private stopListening: (() => void) | null = null
  private clockChecked = false
  private cloud: Cloud
  private onChange: (changes: Change[]) => void
  private onStatus: (status: SyncStatus) => void

  constructor(cloud: Cloud, onChange: (changes: Change[]) => void, onStatus: (status: SyncStatus) => void) {
    this.cloud = cloud
    this.onChange = onChange
    this.onStatus = onStatus
  }

  /** Exchange changes now. Resolves when done, also when it failed. */
  sync(): Promise<void> {
    if (this.stopped) return Promise.resolve()
    if (this.running) {
      this.again = true
      return this.running
    }
    this.schedule(null)
    this.running = this.run().finally(() => { this.running = null })
    return this.running
  }

  /** Something was edited: send it once the person pauses. */
  changed() {
    if (this.stopped) return
    if (this.running) this.again = true
    else if (!this.failures) this.schedule(AFTER_CHANGE)
  }

  /** Resolves once nothing more will be stored. */
  async stop() {
    this.stopped = true
    this.schedule(null)
    this.stopListening?.()
    await this.running
  }

  private schedule(ms: number | null) {
    if (this.timer) clearTimeout(this.timer)
    this.timer = ms === null || this.stopped ? null : setTimeout(() => this.sync(), ms)
  }

  private async run() {
    this.onStatus('syncing')
    try {
      do {
        this.again = false
        // First, or an edit from when the clock was ahead could win from what comes in and then be refused.
        await this.checkClock()
        // While listening, what others change arrives by itself.
        if (!this.stopListening) await this.pull()
        const refused = await this.push()
        if (this.stopped) return
        if (refused) {
          this.failures = RETRY.length
          this.schedule(RETRY.at(-1)!)
          return this.onStatus('attention')
        }
      } while (this.again)
      this.failures = 0
      await this.listen()
      if (!this.stopped) this.onStatus('synced')
    } catch (error) {
      if (this.stopped) return
      if (error instanceof UpdateNeededError) {
        this.stopped = true
        this.schedule(null)
        this.stopListening?.()
        return this.onStatus('updateNeeded')
      }
      // The connection may have been away long enough to miss something.
      this.stopListening?.()
      this.stopListening = null
      this.schedule(RETRY[Math.min(this.failures, RETRY.length - 1)])
      this.failures++
      this.onStatus('waiting')
    }
  }

  private async pull() {
    const cursor = await getKnown('cursor')
    await this.take(await this.cloud.fetchSince(cursor === undefined ? null : cursor - OVERLAP))
  }

  private async take({ docs, cursor }: Page) {
    if (this.stopped) return
    // Checked before anything is stored, so an old version never damages new data.
    if (docs.some((doc) => doc.schemaVersion > SCHEMA_VERSION)) throw new UpdateNeededError()
    const changes = await applyDocs(docs, cursor)
    if (!changes.length) return
    this.onChange(changes)
    // Keeping both versions of a note makes a new one to send.
    if (!this.running) this.changed()
  }

  private async checkClock() {
    if (this.clockChecked || !(await pendingCount())) return
    const offset = Math.round(await this.cloud.clockOffset())
    await setKnown('offset', offset)
    await correctFuture(Date.now() + offset)
    this.clockChecked = true
  }

  /** Send every change. True when the server refused some of them for good. */
  private async push(): Promise<boolean> {
    if (!(await pendingCount())) return false
    await this.checkClock()
    const refused = new Set<string>()
    while (!this.stopped) {
      const docs = (await pendingDocs(BATCH + refused.size)).filter((doc) => !refused.has(doc.id))
      if (!docs.length) break
      try {
        await markSending(docs)
        await this.cloud.commit(docs)
        await markSent(docs)
      } catch (error) {
        if (!(error instanceof RefusedError)) throw error
        // One of them lost to another device's version. Get that, then go one by one.
        await this.pull()
        const ids = new Set(docs.map((doc) => doc.id))
        for (const doc of (await pendingDocs(BATCH + refused.size)).filter(({ id }) => ids.has(id))) {
          try {
            await markSending([doc])
            await this.cloud.commit([doc])
            await markSent([doc])
          } catch (one) {
            if (!(one instanceof RefusedError)) throw one
            refused.add(doc.id)
          }
        }
      }
    }
    // The device's clock may have been changed since.
    if (refused.size) this.clockChecked = false
    return refused.size > 0
  }

  private async listen() {
    if (this.stopListening || this.stopped) return
    const cursor = ((await getKnown('cursor')) ?? 0) - OVERLAP
    if (this.stopped) return
    this.stopListening = this.cloud.listen(
      Math.max(cursor, 0),
      (page) => { this.take(page).catch(() => { this.stopListening?.(); this.stopListening = null; void this.sync() }) },
      () => {
        this.stopListening = null
        this.schedule(RETRY[0])
      },
    )
  }
}
