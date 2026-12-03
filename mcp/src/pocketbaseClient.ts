import PocketBase from 'pocketbase'

const POCKETBASE_URL = process.env.POCKETBASE_URL || 'http://localhost:8090'
const SERVICE_EMAIL = process.env.POCKETBASE_SERVICE_EMAIL
const SERVICE_PASSWORD = process.env.POCKETBASE_SERVICE_PASSWORD

export const pb = new PocketBase(POCKETBASE_URL)

let authPromise: Promise<void> | null = null

// Logs in once (lazily) as a dedicated `editors` service account and reuses
// the session for every request. Re-authenticates if the SDK's stored token
// ever goes stale.
export async function ensureAuth(): Promise<void> {
  if (pb.authStore.isValid) return

  if (!SERVICE_EMAIL || !SERVICE_PASSWORD) {
    throw new Error(
      'POCKETBASE_SERVICE_EMAIL / POCKETBASE_SERVICE_PASSWORD must be set (see .env.example)'
    )
  }

  if (!authPromise) {
    authPromise = pb
      .collection('editors')
      .authWithPassword(SERVICE_EMAIL, SERVICE_PASSWORD)
      .then(() => undefined)
      .finally(() => {
        // Cleared so an expired session can log in again.
        authPromise = null
      })
  }

  await authPromise
}
