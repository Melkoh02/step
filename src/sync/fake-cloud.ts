/* Stands in for Firestore in tests. Enforces what firestore.rules enforces. */
import { RefusedError, type Cloud, type Page } from './engine'
import type { SyncDoc } from './local'

export class FakeCloud implements Cloud {
  records = new Map<string, SyncDoc & { updatedAt: number }>()
  online = true
  /** Stores the next commit, but the device never hears that it worked. */
  loseNextAnswer = false
  /** How far the server's clock is ahead of the device's. */
  offset = 0
  /** The server's time, for when something was stored. */
  clock = 1_000_000
  private listeners = new Set<{ onPage: (page: Page) => void; onError: () => void }>()

  private check() { if (!this.online) throw new Error('offline') }

  async fetchSince(cursor: number | null): Promise<Page> {
    this.check()
    const docs = [...this.records.values()].filter((record) => cursor === null || record.updatedAt > cursor)
    return { docs, cursor: Math.max(0, ...docs.map((doc) => doc.updatedAt)) }
  }

  async commit(docs: SyncDoc[]) {
    this.check()
    for (const doc of docs) {
      const stored = this.records.get(doc.id)
      if (doc.editedAt >= Date.now() + this.offset + 864e5) throw new RefusedError('future')
      if (stored && doc.editedAt <= stored.editedAt) throw new RefusedError('older edit')
    }
    this.clock++
    for (const doc of docs) this.records.set(doc.id, { ...doc, updatedAt: this.clock })
    if (this.loseNextAnswer) {
      this.loseNextAnswer = false
      // Whoever listens doesn't hear of it either, but knows that the connection was lost.
      const cut = [...this.listeners]
      this.listeners.clear()
      for (const { onError } of cut) onError()
      throw new Error('connection lost')
    }
    for (const { onPage } of this.listeners) onPage({ docs, cursor: this.clock })
  }

  listen(_: number, onPage: (page: Page) => void, onError: () => void) {
    const listener = { onPage, onError }
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  async clockOffset() { this.check(); return this.offset }
}
