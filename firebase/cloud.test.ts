/* The database rules, and the Firestore side of syncing, against the emulator. */
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, setLogLevel, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FirestoreCloud } from '../src/sync/cloud'
import { RefusedError, type Page } from '../src/sync/engine'
import type { SyncDoc } from '../src/sync/local'

let env: RulesTestEnvironment
beforeAll(async () => {
  setLogLevel('silent')
  env = await initializeTestEnvironment({ projectId: 'demo-step', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
beforeEach(() => env.clearFirestore())
afterAll(() => env.cleanup())

const as = (uid: string, email_verified = true) => env.authenticatedContext(uid, { email_verified }).firestore() as unknown as Firestore
const nobody = () => env.unauthenticatedContext().firestore() as unknown as Firestore
const at = (db: Firestore, id = 'r1', uid = 'ana') => doc(db, 'users', uid, 'records', id)
const record = (some = {}) => ({ kind: 'tasks', editedAt: 1000, deleted: false, data: '{}', schemaVersion: 1, updatedAt: serverTimestamp(), ...some })
const sent = (id: string, editedAt = 1000): SyncDoc => ({ id, kind: 'tasks', data: '{}', editedAt, deleted: false, schemaVersion: 1 })

describe('who can reach a record', () => {
  it('lets the owner read, write and delete', async () => {
    await assertSucceeds(setDoc(at(as('ana')), record()))
    await assertSucceeds(getDoc(at(as('ana'))))
    await assertSucceeds(getDocs(collection(as('ana'), 'users', 'ana', 'records')))
    await assertSucceeds(deleteDoc(at(as('ana'))))
  })
  it('refuses everyone else', async () => {
    await setDoc(at(as('ana')), record())
    for (const db of [as('ben'), as('ana', false), nobody()]) {
      await assertFails(getDoc(at(db)))
      await assertFails(setDoc(at(db), record({ editedAt: 2000 })))
      await assertFails(deleteDoc(at(db)))
    }
    await assertFails(setDoc(doc(as('ana'), 'other', 'x'), { a: 1 }))
  })
})

describe('what a record may hold', () => {
  it.each([
    ['another kind', { kind: 'users' }], ['another field', { extra: 1 }], ['no edit time', { editedAt: 0 }], ['a time far ahead', { editedAt: Date.now() + 2 * 864e5 }],
    ['its own server time', { updatedAt: new Date(0) }], ['too much', { data: 'x'.repeat(500_001) }],
  ])('refuses %s', (_, some) => assertFails(setDoc(at(as('ana')), record(some))))
  it('refuses an older or equal edit, and another kind', async () => {
    await setDoc(at(as('ana')), record())
    await assertFails(setDoc(at(as('ana')), record({ editedAt: 999 })))
    await assertFails(setDoc(at(as('ana')), record()))
    await assertFails(setDoc(at(as('ana')), record({ editedAt: 1001, kind: 'notes' })))
    await assertSucceeds(setDoc(at(as('ana')), record({ editedAt: 1001, deleted: true, data: '' })))
  })
})

describe('the cloud', () => {
  it('stores, fetches and clears more than one page', async () => {
    const cloud = new FirestoreCloud(as('ana'), 'ana')
    for (let i = 0; i < 3; i++) await cloud.commit(Array.from({ length: 200 }, (_, j) => sent(`${i}-${j}`)))
    const { docs, cursor } = await cloud.fetchSince(null)
    expect(docs).toHaveLength(600)
    expect(docs[0]).toMatchObject({ kind: 'tasks', editedAt: 1000 })
    expect((await cloud.fetchSince(cursor)).docs.length).toBeLessThan(200)
    await cloud.clockOffset()
    await cloud.deleteEverything()
    expect((await cloud.fetchSince(null)).docs).toHaveLength(0)
  })
  it('stores all or nothing, and says it was refused', async () => {
    const cloud = new FirestoreCloud(as('ana'), 'ana')
    await cloud.commit([sent('a', 5000)])
    await expect(cloud.commit([sent('b'), sent('a', 4000)])).rejects.toBeInstanceOf(RefusedError)
    expect((await cloud.fetchSince(null)).docs.map(({ id }) => id)).toEqual(['a'])
  })
  it('tells another device', async () => {
    const pages: Page[] = [], stop = new FirestoreCloud(as('ana'), 'ana').listen(0, (page) => pages.push(page), () => {})
    await new FirestoreCloud(as('ana'), 'ana').commit([sent('a')])
    await vi.waitFor(() => expect(pages.flatMap((page) => page.docs).map(({ id }) => id)).toEqual(['a']), 5000)
    stop()
  })
  it('gets a new token when the old one says the address isn’t confirmed', async () => {
    const renew = vi.fn(async () => {})
    const cloud = new FirestoreCloud(as('ana', false), 'ana', renew)
    await expect(cloud.clockOffset()).rejects.toThrow()
    expect(renew).toHaveBeenCalledTimes(1)
    await expect(cloud.fetchSince(null)).rejects.toThrow()
    expect(renew).toHaveBeenCalledTimes(2)
  })
  it('knows how far the clock is off', async () => {
    expect(Math.abs(await new FirestoreCloud(as('ana'), 'ana').clockOffset())).toBeLessThan(5000)
  })
})
