/* The part that needs Firebase. It is fetched when someone signs in, not before. */
import { initializeApp } from 'firebase/app'
import {
  connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, getAuth, getIdToken, GoogleAuthProvider, onAuthStateChanged,
  reauthenticateWithCredential, reauthenticateWithPopup, reload, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup,
  signOut, updatePassword, verifyBeforeUpdateEmail, type User,
} from 'firebase/auth'
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache } from 'firebase/firestore'
import { FirestoreCloud } from './cloud'
import { CONFIG, EMULATOR } from './config'

const app = initializeApp(CONFIG!)
const auth = getAuth(app)
// Step keeps its own copy, so Firestore doesn't need one.
const db = initializeFirestore(app, { localCache: memoryLocalCache() })
if (EMULATOR) {
  connectAuthEmulator(auth, 'http://localhost:9199', { disableWarnings: true })
  connectFirestoreEmulator(db, 'localhost', 8280)
}

const user = () => {
  if (!auth.currentUser) throw new Error('Nobody is signed in')
  return auth.currentUser
}
const renew = async () => { if (auth.currentUser) await getIdToken(auth.currentUser, true) }

export type Person = { uid: string; email: string; verified: boolean; hasPassword: boolean }
const personOf = (some: User): Person => ({ uid: some.uid, email: some.email ?? '', verified: some.emailVerified, hasPassword: some.providerData.some(({ providerId }) => providerId === 'password') })
export const currentPerson = () => (auth.currentUser ? personOf(auth.currentUser) : null)
export const watch = (onPerson: (person: Person | null) => void) => onAuthStateChanged(auth, (some) => onPerson(some && personOf(some)))
export const cloudFor = (uid: string) => new FirestoreCloud(db, uid, renew)

export const signInWithGoogle = async () => { await signInWithPopup(auth, new GoogleAuthProvider()) }
export const signInWithEmail = async (email: string, password: string) => { await signInWithEmailAndPassword(auth, email, password) }
export async function signUp(email: string, password: string) {
  const made = await createUserWithEmailAndPassword(auth, email, password)
  // The account exists now. If the email fails, the next screen can send it again.
  await sendEmailVerification(made.user).catch(() => {})
}
/** Ends well whether or not the address has an account, so it can't be used to find out. */
export const sendReset = (email: string) => sendPasswordResetEmail(auth, email).catch((error) => { if (error.code !== 'auth/user-not-found') throw error })
export const sendVerification = () => sendEmailVerification(user())
/** Asks the server whether the address was confirmed. */
export async function checkVerified() {
  await reload(user())
  if (!user().emailVerified) return false
  // The database rules read this from the token, which still has the old answer.
  await renew()
  return true
}
export const leave = () => signOut(auth)

const ENDED = ['auth/user-token-expired', 'auth/invalid-refresh-token', 'auth/invalid-user-token', 'auth/user-disabled', 'auth/user-not-found']
/** Whether the account was deleted, or its password changed, on another device. */
export async function hasEnded() {
  try {
    if (auth.currentUser) await reload(auth.currentUser)
    return false
  } catch (error) {
    return ENDED.includes((error as { code?: string }).code ?? '')
  }
}

/** Checks it is really them: by password, or by Google when they have none. */
async function confirm(password: string | null) {
  if (password === null) await reauthenticateWithPopup(user(), new GoogleAuthProvider())
  else await reauthenticateWithCredential(user(), EmailAuthProvider.credential(user().email!, password))
}
export const changePassword = async (current: string, next: string) => { await confirm(current); await updatePassword(user(), next) }
/** The address changes once the person opens the link sent to the new one. */
export const changeEmail = async (password: string, email: string) => { await confirm(password); await verifyBeforeUpdateEmail(user(), email) }
export const confirmIdentity = confirm
/** Everything in the cloud, then the account. The data goes first: without an account nobody may delete it any more. */
export async function deleteAccount() {
  await cloudFor(user().uid).deleteEverything()
  await deleteUser(user())
}
