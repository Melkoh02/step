import type { FirebaseOptions } from 'firebase/app'

/** With `VITE_EMULATOR=1` the app uses the Firebase emulators on this computer. */
export const EMULATOR = import.meta.env.VITE_EMULATOR === '1'

/**
 * Which Firebase project keeps the accounts. These values are public: firestore.rules is what
 * protects the data. Without them Step works on one device and offers no sign-in.
 */
const PROJECT: FirebaseOptions | null = {
  apiKey: 'AIzaSyD_B_ZGWNH8X9F2qvOGligpkGmvd0AOvew',
  // The app's own address, so Google's window shows it and no browser blocks its storage.
  authDomain: 'step.melkoh.dev',
  projectId: 'melkoh-step',
  appId: '1:466833778122:web:4e85b979dc33e47d581b33',
}

export const CONFIG: FirebaseOptions | null = EMULATOR ? { apiKey: 'demo', projectId: 'demo-step', authDomain: 'localhost' } : PROJECT
export const canSignIn = !!CONFIG
