import type { FirebaseOptions } from 'firebase/app'

/** With `VITE_EMULATOR=1` the app uses the Firebase emulators on this computer. */
export const EMULATOR = import.meta.env.VITE_EMULATOR === '1'

/**
 * Which Firebase project keeps the accounts. These values are public: firestore.rules is what
 * protects the data. Without them Step works on one device and offers no sign-in.
 */
const PROJECT: FirebaseOptions | null = null

export const CONFIG: FirebaseOptions | null = EMULATOR ? { apiKey: 'demo', projectId: 'demo-step', authDomain: 'localhost' } : PROJECT
export const canSignIn = !!CONFIG
