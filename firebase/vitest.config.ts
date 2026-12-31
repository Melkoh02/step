import { defineConfig } from 'vitest/config'

/** Needs the Firestore emulator, so `npm test` leaves these out. */
export default defineConfig({ test: { dir: 'firebase', testTimeout: 15_000 } })
